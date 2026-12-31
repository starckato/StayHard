// 큐록 · src/lib/import-merge.tests.js
// 가져온 활동 합치기 테스트 (C-022, SPECS/2026-12-31-import-keeps-edits)

import { importedWorkoutIds, mergeImportedWorkouts } from './import-merge.js';

const _cases = [];
function t(name, fn) { _cases.push({ name, fn }); }

const run = (id, extra = {}) => ({ type: 'activity', name: '러닝', status: 'done', _srcId: id, ...extra });
const gym = () => ({ type: 'gym', sessionName: '헬스', status: 'done', exercises: [] });
const ids = (list) => list.map((w) => w._srcId || w.sessionName || w.name).join();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ───── importedWorkoutIds ────────────────────────────
t('ids · workouts·_loadedSnap·_woBase 의 합, 중복 제거',
  () => same(importedWorkoutIds({
    workouts: [gym(), run('A')], _loadedSnap: { workouts: [run('A'), run('B')] }, _woBase: [run('C')],
  }), ['A', 'B', 'C']));

t('ids · null·빈 기록·null 항목 → 빈 목록',
  () => same(importedWorkoutIds(null), []) && same(importedWorkoutIds(undefined), [])
     && same(importedWorkoutIds({}), []) && same(importedWorkoutIds({ workouts: [null, gym()], _loadedSnap: null }), []));

t('ids · 요청 전 서버 목록을 주면 함께 센다 — 캐시에서 이미 지운 활동 포함',
  () => same(importedWorkoutIds({ workouts: [gym(), run('A')] }, [run('OLD'), run('A'), gym(), null]), ['A', 'OLD'])
     && same(importedWorkoutIds(null, [run('OLD')]), ['OLD']) && same(importedWorkoutIds({ workouts: [run('A')] }, null), ['A']));

// ───── mergeImportedWorkouts ─────────────────────────
t('merge · 새 항목만 맨 뒤, 기존 순서와 객체 그대로', () => {
  const log = { workouts: [gym(), run('A', { meta: '편집함' })] };
  const r = mergeImportedWorkouts(log, [run('N'), run('A'), gym()], []);
  return ids(r.workouts) === '헬스,A,N' && r.workouts[0] === log.workouts[0] && r.workouts[1] === log.workouts[1];
});

t('merge · 이미 있는 id 뿐이면 바꿀 필드 없음(null)',
  () => mergeImportedWorkouts({ workouts: [run('A')] }, [run('A')], []) === null);

t('merge · 유저가 지운 id 는 되살리지 않음 — 요청 전 목록',
  () => mergeImportedWorkouts({ workouts: [] }, [run('A')], ['A']) === null);

t('merge · 유저가 지운 id 는 되살리지 않음 — _loadedSnap',
  () => mergeImportedWorkouts({ workouts: [], _loadedSnap: { workouts: [run('A')] } }, [run('A')], []) === null);

t('merge · 유저가 지운 id 는 되살리지 않음 — _woBase',
  () => mergeImportedWorkouts({ workouts: [], _woBase: [run('A')] }, [run('A')], []) === null);

t('merge · 기준값 없이 저장 대기 중인 삭제도 요청 전 서버 목록이 있으면 유지', () => {
  const log = { workouts: [gym()] }; // 부팅 미리읽기로 만든 캐시 — _loadedSnap 없음, OLD 는 방금 지움
  const before = importedWorkoutIds(log, [gym(), run('OLD')]);
  return ids(mergeImportedWorkouts(log, [gym(), run('OLD'), run('N')], before).workouts) === '헬스,N';
});

t('merge · _srcId 없는 서버 항목과 null 항목 무시',
  () => ids(mergeImportedWorkouts({ workouts: [] }, [gym(), null, run('N')], []).workouts) === 'N');

t('merge · 서버 안의 중복 id 는 첫 항목만', () => {
  const r = mergeImportedWorkouts({ workouts: [] }, [run('N', { meta: '첫째' }), run('N', { meta: '둘째' })], []);
  return r.workouts.length === 1 && r.workouts[0].meta === '첫째';
});

t('merge · 기준값이 있으면 함께 갱신, _loadedSnap 의 다른 필드 유지', () => {
  const r = mergeImportedWorkouts(
    { workouts: [], _woBase: [run('A')], _loadedSnap: { workouts: [run('A')], meals: [{ name: '점심' }] } }, [run('N')], []);
  return ids(r._woBase) === 'A,N' && ids(r._loadedSnap.workouts) === 'A,N' && r._loadedSnap.meals[0].name === '점심';
});

t('merge · 빈 배열 _woBase 도 기준값으로 갱신',
  () => ids(mergeImportedWorkouts({ workouts: [], _woBase: [] }, [run('N')], [])._woBase) === 'N');

t('merge · 기준값이 없으면 만들지 않고, 다른 필드도 돌려주지 않음',
  () => same(Object.keys(mergeImportedWorkouts({ workouts: [], water_cups: 5 }, [run('N')], [])), ['workouts']));

t('merge · 캐시와 기준값의 새 항목은 서로 다른 복사본', () => {
  const server = [run('N')];
  const r = mergeImportedWorkouts({ workouts: [], _woBase: [], _loadedSnap: { workouts: [] } }, server, []);
  return new Set([server[0], r.workouts[0], r._woBase[0], r._loadedSnap.workouts[0]]).size === 4;
});

t('merge · null 입력 → null, workouts 없는 기록에는 새로 붙임',
  () => mergeImportedWorkouts(null, [run('N')], []) === null
     && mergeImportedWorkouts({ workouts: [] }, null, null) === null
     && ids(mergeImportedWorkouts({}, [run('N')], null).workouts) === 'N');

t('merge · 입력 원본 불변', () => {
  const log = { workouts: [run('A')], _woBase: [run('A')], _loadedSnap: { workouts: [run('A')] } };
  const server = [run('A'), run('N')]; const before = ['B'];
  const snap = JSON.stringify([log, server, before]);
  mergeImportedWorkouts(log, server, before);
  return JSON.stringify([log, server, before]) === snap;
});

t('merge · 두 번 적용해도 같은 결과', () => {
  const log = { workouts: [gym()], _woBase: [] };
  const once = { ...log, ...mergeImportedWorkouts(log, [run('N')], []) };
  return ids(once.workouts) === '헬스,N' && mergeImportedWorkouts(once, [run('N')], []) === null;
});

t('merge · 합친 뒤 유저가 지우면 다시 붙이지 않음', () => {
  const log = { workouts: [], _woBase: [] };
  const merged = { ...log, ...mergeImportedWorkouts(log, [run('N')], []) };
  return mergeImportedWorkouts({ ...merged, workouts: [] }, [run('N')], []) === null;
});

// ───── Runner ────────────────────────────────────────
export function runImportMergeTests() {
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
  console.log('[import-merge-tests] pass=%d fail=%d total=%d', pass, fail, _cases.length);
  if (fails.length) console.warn('FAILS:\n  ' + fails.join('\n  '));
  return { pass, fail, total: _cases.length, fails };
}

if (typeof window !== 'undefined') {
  window.runImportMergeTests = runImportMergeTests;
}
