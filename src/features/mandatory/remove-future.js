// 큐록 · features/mandatory/remove-future.js
// '이후 일정 모두 삭제' — 선택한 루틴 1개만 정본(profiles.routine_defs)과 오늘~+14일에서 제거.
//
// 목록을 통째로 교체하지 않는다. 날짜별로 자기 목록을 읽어 이름 하나만 뺀다.
// 읽기에 실패한 곳에는 쓰지 않고, DB 처리가 성공한 날짜만 캐시를 갱신한다.

import { dkey } from '../../lib/date.js';
import { removeMandatoryByName } from './merge.js';

const FUTURE_DAYS = 14;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

/** 오늘 ~ 14일 후의 날짜 키 (현지 시간, 오늘 포함 15개). */
export function futureDateKeys(today = new Date()) {
  return Array.from({ length: FUTURE_DAYS + 1 }, (_, i) =>
    dkey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + i)));
}

// 구 계정 fallback 항목 → routine_defs 저장 형태 (syncProfileRoutineDefs 와 동일 필드)
const toDef = (r) => ({
  name: r.name,
  days: r.days || EVERY_DAY,
  _scoreType: r._scoreType || null,
  end_date: r.end_date || null,
});

async function removeFromDefs({ sb, userId, name, fallbackDefs, onDefsSaved }) {
  const { data, error } = await sb.from('profiles').select('routine_defs').eq('id', userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('profile not found');

  const isCanonical = Array.isArray(data.routine_defs);
  const current = isCanonical ? data.routine_defs : await fallbackDefs;
  if (!Array.isArray(current)) throw new Error('routine definitions unavailable');

  const remaining = removeMandatoryByName(current, name);
  const next = isCanonical ? remaining : remaining.map(toDef);
  if (!isCanonical || next.length !== current.length) {
    const { error: writeError } = await sb.from('profiles').update({ routine_defs: next }).eq('id', userId);
    if (writeError) throw writeError;
  }
  onDefsSaved?.(next);
}

async function removeFromDate({ sb, userId, name, logCache }, key) {
  const { data, error } = await sb.from('daily_logs')
    .select('mandatory').eq('user_id', userId).eq('log_date', key).maybeSingle();
  if (error) throw error;

  const current = Array.isArray(data?.mandatory) ? data.mandatory : [];
  const next = removeMandatoryByName(current, name);
  // update 만 사용 — 행이 없는 날짜에 빈 행을 만들지 않는다.
  if (next.length !== current.length) {
    const { error: writeError } = await sb.from('daily_logs')
      .update({ mandatory: next }).eq('user_id', userId).eq('log_date', key);
    if (writeError) throw writeError;
  }
  // 캐시는 DB 값이 아니라 자기 목록에서 뺀다 (아직 저장 안 된 완료 상태 보존).
  // 열린 화면의 log 가 같은 객체를 참조하므로 날짜 객체는 유지하고 목록만 새로 넣는다.
  const day = logCache[key];
  if (day) day.mandatory = removeMandatoryByName(day.mandatory, name);
}

/**
 * @param {object} o
 * @param {object} o.sb             — supabase client
 * @param {string} o.userId
 * @param {string} o.name           — 제거할 루틴 이름
 * @param {string} o.skipKey        — 클릭한 날짜 (호출자가 이미 저장)
 * @param {object} o.logCache       — { [dateKey]: log }
 * @param {Array|Promise<Array>} [o.fallbackDefs] — routine_defs 가 배열이 아닌 구 계정용, 삭제 전 정의 목록
 * @param {(defs: Array) => void} [o.onDefsSaved] — 정본 저장 성공 시 호출
 * @param {string[]} [o.dates]
 * @returns {Promise<{failed: number, okKeys: string[]}>}
 */
export async function removeRoutineFromFuture(o) {
  let failed = 0;
  const okKeys = [];

  // 정본 먼저 — 진행 중 다른 날짜를 열어도 지운 루틴이 새 날짜에 다시 심기지 않게.
  try {
    await removeFromDefs(o);
  } catch (e) {
    failed++;
    console.warn('[removeRoutineFromFuture] routine_defs', e?.message || e);
  }

  const targets = (o.dates || futureDateKeys()).filter(k => k !== o.skipKey);
  await Promise.all(targets.map(async (key) => {
    try {
      await removeFromDate(o, key);
      okKeys.push(key);
    } catch (e) {
      failed++;
      console.warn('[removeRoutineFromFuture]', key, e?.message || e);
    }
  }));
  return { failed, okKeys };
}
