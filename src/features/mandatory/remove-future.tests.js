// 큐록 · src/features/mandatory/remove-future.tests.js
// '이후 일정 모두 삭제' 전파 — 가짜 sb 로 데이터 보존·부분 실패를 검증.

import { futureDateKeys, removeRoutineFromFuture } from './remove-future.js';

const _cases = [];
function t(name, fn) { _cases.push({ name, fn }); }

const UID = 'u1';
const TODAY = '2026-12-28';
const DATES = futureDateKeys(new Date(2026, 11, 28, 15, 0));
const A = { type: 'custom', name: 'A', done: false, fail: false, days: [0, 1, 2, 3, 4, 5, 6] };
const B = { type: 'custom', name: 'B', done: true, fail: false, days: [0, 2], _autoSkipped: true };
const C = { type: 'custom', name: 'C', done: false, fail: true, end_date: '2027-01-31' };
const DIET = { type: 'diet', name: '식단', done: true };
const defOf = (m) => ({ name: m.name, days: [0, 1, 2, 3, 4, 5, 6], _scoreType: null, end_date: null });

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** rows: { [dateKey]: mandatory }, failOn(op, table, key) 가 true 면 { error } 를 돌려준다. */
function fakeSb({ rows = {}, defs = null, failOn = () => false } = {}) {
  const db = { rows: clone(rows), defs: clone(defs) };
  const writes = [];
  const run = (op, table, filters, payload) => {
    const key = table === 'profiles' ? filters.id : filters.log_date;
    if (op !== 'select') writes.push({ op, table, key, filters, payload: clone(payload) });
    if (failOn(op, table, key)) return { data: null, error: { message: 'boom' } };
    if (table === 'profiles') {
      if (op === 'select') return { data: { routine_defs: clone(db.defs) }, error: null };
      db.defs = clone(payload.routine_defs);
      return { data: null, error: null };
    }
    const exists = key in db.rows;
    if (op === 'select') return { data: exists ? { mandatory: clone(db.rows[key]) } : null, error: null };
    if (exists || op === 'upsert') db.rows[key] = clone(payload.mandatory);
    return { data: null, error: null };
  };
  const query = (op, table, payload) => {
    const filters = {};
    const q = {
      eq(col, val) { filters[col] = val; return q; },
      maybeSingle: async () => run(op, table, filters, payload),
      then: (ok, ng) => Promise.resolve().then(() => run(op, table, filters, payload)).then(ok, ng),
    };
    return q;
  };
  const from = (table) => ({
    select: () => query('select', table),
    update: (payload) => query('update', table, payload),
    upsert: (payload) => query('upsert', table, payload),
  });
  return { from, db, writes };
}

async function remove(sb, opts = {}) {
  const saved = [];
  const result = await removeRoutineFromFuture({
    sb, userId: UID, name: 'A', dates: DATES, skipKey: TODAY, logCache: {},
    fallbackDefs: null, onDefsSaved: (d) => saved.push(d), ...opts,
  });
  return { ...result, saved };
}

t('dates · 오늘 ~ +14일 15개 (연말 경계 포함)',
  () => DATES.length === 15 && DATES[0] === TODAY && DATES[4] === '2027-01-01' && DATES[14] === '2027-01-11');

t('AC1 · DB·캐시에서 A 만 제거, 그 날짜에만 있는 B/C/derived 는 필드까지 보존',
  async () => {
    const sb = fakeSb({ rows: { '2026-12-29': [DIET, A, B, C], '2027-01-11': [B, A] }, defs: [defOf(A), defOf(B)] });
    const logCache = { '2026-12-29': { weight: 70, mandatory: clone([DIET, A, B, C]) } };
    const r = await remove(sb, { logCache });
    return r.failed === 0
      && same(sb.db.rows['2026-12-29'], [DIET, B, C])
      && same(sb.db.rows['2027-01-11'], [B])
      && same(logCache['2026-12-29'], { weight: 70, mandatory: [DIET, B, C] })
      && same(sb.db.defs, [defOf(B)]);
  });

t('AC1 · 캐시의 아직 저장 안 된 완료 상태는 DB 값으로 덮이지 않음',
  async () => {
    const sb = fakeSb({ rows: { '2026-12-29': [A, { ...B, done: false }] }, defs: [] });
    const logCache = { '2026-12-29': { mandatory: clone([A, B]) } };
    await remove(sb, { logCache });
    return logCache['2026-12-29'].mandatory[0].done === true && sb.db.rows['2026-12-29'][0].done === false;
  });

t('AC1 · 캐시 항목 객체의 참조 유지 (열린 화면의 log 와 같은 객체)',
  async () => {
    const day = { mandatory: clone([A, B]) };
    const logCache = { '2026-12-29': day };
    await remove(fakeSb({ rows: { '2026-12-29': [A, B] }, defs: [] }), { logCache });
    return logCache['2026-12-29'] === day && same(day.mandatory, [B]);
  });

t('AC2 · 마지막 루틴 삭제 → 이후 날짜·캐시·routine_defs 모두 []',
  async () => {
    const sb = fakeSb({ rows: { '2026-12-29': [A] }, defs: [defOf(A)] });
    const logCache = { '2026-12-29': { mandatory: [clone(A)] }, '2026-12-30': { mandatory: [clone(A)] } };
    const r = await remove(sb, { logCache });
    return same(sb.db.rows['2026-12-29'], []) && same(sb.db.defs, []) && same(r.saved, [[]])
      && logCache['2026-12-29'].mandatory.length === 0 && logCache['2026-12-30'].mandatory.length === 0;
  });

t('AC2 · 정본을 날짜보다 먼저 저장 (이동 중 새로 만들어지는 날짜에 A 재유입 차단)',
  async () => {
    const sb = fakeSb({ rows: { '2026-12-29': [A] }, defs: [defOf(A)] });
    await remove(sb);
    return sb.writes[0].table === 'profiles' && sb.writes[1].table === 'daily_logs';
  });

t('AC3 · 과거 날짜에서 삭제 → 오늘·정본에서 A 만 빠지고 나머지 유지',
  async () => {
    const sb = fakeSb({ rows: { '2026-12-25': [A], [TODAY]: [A, B, C] }, defs: [defOf(A), defOf(B), defOf(C)] });
    const r = await remove(sb, { skipKey: '2026-12-25' });
    return same(sb.db.rows[TODAY], [B, C]) && same(sb.db.defs, [defOf(B), defOf(C)])
      && same(sb.db.rows['2026-12-25'], [A]) && r.okKeys.includes(TODAY);
  });

t('제외 · 클릭한 날짜는 읽지도 쓰지도 않음',
  async () => {
    const sb = fakeSb({ rows: { [TODAY]: [A, B] }, defs: [] });
    const r = await remove(sb);
    return same(sb.db.rows[TODAY], [A, B]) && !r.okKeys.includes(TODAY);
  });

t('AC4 · 행 없는 날짜·대상 없는 날짜는 쓰기 0, 행 생성 0',
  async () => {
    const sb = fakeSb({ rows: { '2026-12-29': [B] }, defs: [defOf(B)] });
    const r = await remove(sb);
    return r.failed === 0 && sb.writes.length === 0 && same(Object.keys(sb.db.rows), ['2026-12-29']);
  });

t('AC4 · daily_logs 쓰기 payload 는 mandatory 뿐, 본인·해당 날짜로 한정',
  async () => {
    const sb = fakeSb({ rows: { '2026-12-29': [A, B], '2026-12-31': [A] }, defs: [defOf(A)] });
    await remove(sb);
    const w = sb.writes.filter(x => x.table === 'daily_logs');
    return w.length === 2 && w.every(x => x.op === 'update' && same(Object.keys(x.payload), ['mandatory'])
      && x.filters.user_id === UID && x.filters.log_date);
  });

for (const op of ['select', 'update']) {
  t('AC5 · 한 날짜 ' + op + ' error → 그 날짜 캐시 불변, 나머지는 처리, failed=1',
    async () => {
      const bad = '2026-12-30';
      const sb = fakeSb({
        rows: { '2026-12-29': [A, B], [bad]: [A, B], '2026-12-31': [A, B] }, defs: [defOf(A)],
        failOn: (o, table, key) => o === op && key === bad,
      });
      const logCache = { [bad]: { mandatory: clone([A, B]) }, '2026-12-31': { mandatory: clone([A, B]) } };
      const r = await remove(sb, { logCache });
      return r.failed === 1 && !r.okKeys.includes(bad)
        && same(sb.db.rows[bad], [A, B]) && same(logCache[bad].mandatory, [A, B])
        && same(sb.db.rows['2026-12-29'], [B]) && same(sb.db.rows['2026-12-31'], [B])
        && same(logCache['2026-12-31'].mandatory, [B]);
    });

  t('AC5 · 정본 ' + op + ' error → failed=1, CP 갱신 없음, 날짜는 처리',
    async () => {
      const sb = fakeSb({
        rows: { '2026-12-29': [A, B] }, defs: [defOf(A), defOf(B)],
        failOn: (o, table) => o === op && table === 'profiles',
      });
      const r = await remove(sb);
      return r.failed === 1 && r.saved.length === 0 && same(sb.db.defs, [defOf(A), defOf(B)])
        && same(sb.db.rows['2026-12-29'], [B]);
    });
}

t('구 계정 · routine_defs 가 배열이 아니면 fallback 에서 A 만 빼고 정본 필드만 저장',
  async () => {
    const sb = fakeSb({ defs: null });
    const fallbackDefs = Promise.resolve([{ ...defOf(A), done: false, type: 'custom' }, { ...defOf(B), done: false, type: 'custom' }]);
    const r = await remove(sb, { fallbackDefs });
    return r.failed === 0 && same(sb.db.defs, [defOf(B)]) && same(r.saved, [[defOf(B)]]);
  });

t('구 계정 · fallback 도 없으면 정본을 쓰지 않고 실패로 셈',
  async () => {
    const sb = fakeSb({ defs: null });
    const r = await remove(sb, { fallbackDefs: null });
    return r.failed === 1 && sb.writes.length === 0;
  });

// ───── Runner ────────────────────────────────────────
export async function runRemoveFutureTests() {
  let pass = 0, fail = 0;
  const fails = [];
  for (const c of _cases) {
    try {
      if (await c.fn()) pass++;
      else { fail++; fails.push(c.name); }
    } catch (e) {
      fail++;
      fails.push(c.name + ' [THROW: ' + (e && e.message) + ']');
    }
  }
  console.log('[mandatory-remove-future-tests] pass=%d fail=%d total=%d', pass, fail, _cases.length);
  if (fails.length) console.warn('FAILS:\n  ' + fails.join('\n  '));
  return { pass, fail, total: _cases.length, fails };
}

if (typeof window !== 'undefined') {
  window.runRemoveFutureTests = runRemoveFutureTests;
}
