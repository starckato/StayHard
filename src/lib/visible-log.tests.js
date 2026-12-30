// 큐록 · src/lib/visible-log.tests.js
// 화면 날짜(selectedKey) 기준 log 선택·복귀 테스트 — 스펙 2026-12-30-log-follows-date (C-020).

import { pickVisibleLog, pickReturnKey } from './visible-log.js';

const _cases = [];
function t(name, fn) { _cases.push({ name, fn }); }

const D = '2026-12-27', PREV = '2026-12-26', TODAY = '2026-12-30';
const mk = (water) => ({ water_cups: water, meals: [], workouts: [], mandatory: [], targets: [] });

// ───── pickVisibleLog ────────────────────────────────
t('pickVisibleLog · 읽은 날짜 = 화면 날짜 → 그 날짜 기록(같은 참조)', () => {
  const cache = { [D]: mk(2) };
  return pickVisibleLog(cache, D, mk(9)) === cache[D];
});

t('pickVisibleLog · 다른 날짜(전날)를 나중에 읽어도 → 화면 날짜 기록', () => {
  const cache = { [D]: mk(2), [PREV]: mk(5) };
  return pickVisibleLog(cache, D, cache[PREV]) === cache[D];
});

t('pickVisibleLog · 화면 날짜가 캐시에 없음 → 호출 전 log 유지', () => {
  const before = mk(9);
  return pickVisibleLog({ [PREV]: mk(5) }, D, before) === before;
});

t('pickVisibleLog · 캐시 자체가 없음 → 호출 전 log 유지', () => {
  const before = mk(9);
  return pickVisibleLog(null, D, before) === before && pickVisibleLog(undefined, D, before) === before;
});

// ───── pickReturnKey ─────────────────────────────────
t('pickReturnKey · 이전 날짜가 캐시에 있음 → 이전 날짜',
  () => pickReturnKey({ [PREV]: mk(5), [TODAY]: mk(1) }, PREV, TODAY) === PREV);

t('pickReturnKey · 이전 날짜 없음 · 오늘 있음 → 오늘',
  () => pickReturnKey({ [TODAY]: mk(1) }, PREV, TODAY) === TODAY);

t('pickReturnKey · 둘 다 없음 → null (되돌리지 않음)',
  () => pickReturnKey({ [D]: mk(1) }, PREV, TODAY) === null
     && pickReturnKey(null, PREV, TODAY) === null);

// ───── 불변성 ────────────────────────────────────────
t('입력 원본 불변 — 캐시·기록을 바꾸거나 키를 추가하지 않음', () => {
  const cache = { [PREV]: mk(5), [TODAY]: mk(1) };
  const before = mk(9);
  const snap = JSON.stringify([cache, before]);
  pickVisibleLog(cache, D, before);
  pickVisibleLog(cache, PREV, before);
  pickReturnKey(cache, D, TODAY);
  return JSON.stringify([cache, before]) === snap;
});

// ───── Runner ────────────────────────────────────────
export function runVisibleLogTests() {
  let pass = 0, fail = 0;
  const fails = [];
  for (const c of _cases) {
    try {
      const ok = c.fn();
      if (ok) pass++;
      else { fail++; fails.push(c.name); }
    } catch (e) {
      fail++;
      fails.push(c.name + ' [THROW: ' + (e && e.message) + ']');
    }
  }
  console.log('[visible-log-tests] pass=%d fail=%d total=%d', pass, fail, _cases.length);
  if (fails.length) console.warn('FAILS:\n  ' + fails.join('\n  '));
  return { pass, fail, total: _cases.length, fails };
}

if (typeof window !== 'undefined') {
  window.runVisibleLogTests = runVisibleLogTests;
}
