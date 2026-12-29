// 큐록 · src/lib/workouts-sync.tests.js
// 앱 저장이 서버가 넣은 운동을 지우지 않고, 유저가 지운 숙제를 되살리지 않는지 검증 (C-019).

import {
  cloneWorkouts, shouldSendWorkouts, mergeServerWorkouts, restoreBackupWorkouts, keepBackupEdits, createSaveTracker,
} from './workouts-sync.js';

const _cases = [];
function t(name, fn) { _cases.push({ name, fn }); }

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const own = (name = '벤치') => ({ type: 'gym', sessionName: name, status: 'done' });
const hw = (id = 'A1', kg = 60) => ({ type: 'gym', sessionName: '숙제', _trainerAssignmentId: id, kg });
const act = (id = 'S1') => ({ type: 'activity', name: '러닝', _srcId: id });

// ───── 보낼지 판정 (스펙 규칙 2 표) ─────────────────────
t('판정 · 캐시 = 기준값 → 안 보냄',
  () => shouldSendWorkouts([own(), hw()], [own(), hw()]) === false);
t('판정 · 캐시 ≠ 기준값 → 보냄 (추가·삭제·수정·전부 삭제)',
  () => shouldSendWorkouts([own(), hw()], [own()]) === true
     && shouldSendWorkouts([own()], [own(), hw()]) === true
     && shouldSendWorkouts([hw('A1', 80)], [hw('A1', 60)]) === true
     && shouldSendWorkouts([], [hw()]) === true);
t('판정 · 기준값 없음 + 빈 캐시 → 안 보냄',
  () => shouldSendWorkouts([], undefined) === false && shouldSendWorkouts(null, null) === false);
t('판정 · 기준값 없음 + 운동 있음 → 보냄',
  () => shouldSendWorkouts([own()], undefined) === true);
t('판정 · null 캐시와 [] 기준값은 같음',
  () => shouldSendWorkouts(null, []) === false);

// ───── 병합 ─────────────────────────────────────────
t('병합 · 서버 추가분만 맨 뒤에, 기존 순서·내용 그대로', () => {
  const r = mergeServerWorkouts([own('a'), own('b')], [own('a')], [hw(), own('a'), act()]);
  return eq(r.workouts, [own('a'), own('b'), hw(), act()]) && eq(r.added, [hw(), act()]);
});
t('병합 · 캐시에 있는 마커는 캐시 값 유지 (중복 없음)', () => {
  const r = mergeServerWorkouts([hw('A1', 70)], [], [hw('A1', 60)]);
  return eq(r.workouts, [hw('A1', 70)]) && r.added.length === 0;
});
t('병합 · 유저가 지운 마커는 되살리지 않음',
  () => eq(mergeServerWorkouts([own()], [own(), hw(), act()], [own(), hw(), act()]).workouts, [own()]));
t('병합 · 수정으로 마커가 빠진 활동의 원본을 되살리지 않음', () => {
  const edited = { type: 'activity', name: '러닝', distance: 7 };
  return eq(mergeServerWorkouts([edited], [act()], [act()]).workouts, [edited]);
});
t('병합 · 삭제한 마커와 새 마커가 함께 있으면 새 것만',
  () => eq(mergeServerWorkouts([own()], [own(), hw('A1')], [own(), hw('A1'), hw('A2')]).workouts, [own(), hw('A2')]));
t('병합 · 숙제와 임포트의 같은 id 는 서로 다른 마커',
  () => eq(mergeServerWorkouts([hw('X')], [], [act('X')]).workouts, [hw('X'), act('X')]));
t('병합 · 마커 없는 서버 항목은 추가하지 않음',
  () => eq(mergeServerWorkouts([own('a')], [own('a')], [own('a'), own('다른 기기')]).workouts, [own('a')]));
t('병합 · 서버 안의 중복 마커는 1개만',
  () => eq(mergeServerWorkouts([], [], [hw(), hw()]).workouts, [hw()]));
t('병합 · null 입력과 깨진 항목', () => {
  const r = mergeServerWorkouts(null, null, null);
  return eq(r, { workouts: [], added: [] })
    && eq(mergeServerWorkouts([null, own()], undefined, [null, hw()]).workouts, [null, own(), hw()]);
});
t('병합 · 두 번 적용해도 같은 결과', () => {
  const server = [own(), hw(), act()];
  const once = mergeServerWorkouts([own()], [own()], server).workouts;
  const twice = mergeServerWorkouts(once, [own()], server);
  return once.length === 3 && eq(twice.workouts, once) && twice.added.length === 0;
});
t('병합 · 입력 원본 불변, 결과는 깊은 복사본', () => {
  const cache = [own()], base = [own()], server = [hw()];
  const before = JSON.stringify([cache, base, server]);
  const r = mergeServerWorkouts(cache, base, server);
  r.workouts[0].status = 'x'; r.workouts[1].kg = 1;
  return JSON.stringify([cache, base, server]) === before && r.workouts.length === 2;
});
t('복사본 · 원본과 분리, null → []', () => {
  const src = [hw()];
  const c = cloneWorkouts(src);
  c[0].kg = 999;
  return src[0].kg === 60 && eq(cloneWorkouts(null), []);
});

// ───── 백업 복원 ─────────────────────────────────────
const log = (workouts, base) => (base === undefined ? { workouts } : { workouts, _woBase: base });

t('복원 · 백업에 운동 변경 없음 → 현재 캐시 유지 (S8)', () => {
  const r = restoreBackupWorkouts(log([own()], [own()]), log([own(), hw()], [own(), hw()]));
  return eq(r.workouts, [own(), hw()]) && eq(r._woBase, [own(), hw()]);
});
t('복원 · 백업의 운동 편집을 살리고 서버 추가분은 뒤에', () => {
  const r = restoreBackupWorkouts(log([own(), own('new')], [own()]), log([own(), hw()], [own(), hw()]));
  return eq(r.workouts, [own(), own('new'), hw()]) && shouldSendWorkouts(r.workouts, r._woBase);
});
t('복원 · 백업에서 지운 숙제는 부활 안 함 + 이후 병합에서도 안 함', () => {
  const r = restoreBackupWorkouts(log([own()], [own(), hw()]), log([own(), hw()], [own(), hw()]));
  return eq(r.workouts, [own()]) && shouldSendWorkouts(r.workouts, r._woBase)
    && eq(mergeServerWorkouts(r.workouts, r._woBase, [own(), hw()]).workouts, [own()]);
});
t('복원 · 뒤에 붙은 서버 항목을 유저가 다시 지워도 부활 안 함', () => {
  const r = restoreBackupWorkouts(log([own('new')], []), log([hw()], [hw()]));
  const afterDelete = r.workouts.filter(w => !w._trainerAssignmentId);
  return r.workouts.length === 2 && eq(mergeServerWorkouts(afterDelete, r._woBase, [hw()]).workouts, [own('new')]);
});
t('복원 · 두 번 적용해도 같은 결과', () => {
  const b = log([own()], [own(), hw()]);
  const once = restoreBackupWorkouts(b, log([own(), hw(), act()], [own(), hw(), act()]));
  return eq(once.workouts, [own(), act()]) && eq(restoreBackupWorkouts(b, once), once);
});
t('복원 · 현재 캐시 없음 → 백업의 운동과 기준값', () => {
  const r = restoreBackupWorkouts(log([own()], [own(), hw()]), undefined);
  const same = restoreBackupWorkouts(log([own()], [own()]), undefined);
  return eq(r, log([own()], [own(), hw()])) && eq(same, log([own()], [own()]));
});
t('복원 · 서버 미확인 빈 캐시가 백업을 지우지 않음',
  () => eq(restoreBackupWorkouts(log([own()], [own()]), log([])).workouts, [own()]));
t('복원 · 구버전 백업(기준값 없음) + 운동 있음 → 백업 살리고 추가', () => {
  const r = restoreBackupWorkouts(log([own('old')]), log([own(), hw()], [own(), hw()]));
  return eq(r.workouts, [own('old'), hw()]) && shouldSendWorkouts(r.workouts, r._woBase);
});
t('복원 · 구버전 백업 + 빈 운동 → 현재 캐시 유지',
  () => eq(restoreBackupWorkouts(log([]), log([hw()], [hw()])), log([hw()], [hw()])));
t('복원 · 기준값이 양쪽 다 없으면 계속 없음',
  () => restoreBackupWorkouts(log([own()]), undefined)._woBase === undefined);
t('복원 · 입력 원본 불변', () => {
  const b = log([own()], [own(), hw()]), c = log([act()], [act()]);
  const before = JSON.stringify([b, c]);
  const r = restoreBackupWorkouts(b, c);
  r.workouts[0].status = 'x'; r._woBase[0].status = 'x';
  return r.workouts.length === 2 && JSON.stringify([b, c]) === before;
});

// ───── 시작 복구가 또 실패했을 때의 백업 ─────────────────
t('백업 유지 · 복구 실패 시 운동 외 백업 편집(물)을 캐시 값으로 덮지 않음', () => {
  const backup = { water_cups: 5, meals: [1], ...log([own()], [own(), hw()]) };
  const cache = { water_cups: 0, meals: [], ...log([own()], [own(), hw(), act()]) };
  const r = keepBackupEdits(backup, cache, cache);
  return r.water_cups === 5 && eq(r.meals, [1]) && eq(r.workouts, cache.workouts) && eq(r._woBase, cache._woBase);
});
t('백업 유지 · 복구 중 유저가 새로 바꾼 컬럼과 운동은 새 값', () => {
  const backup = { water_cups: 5, weight: 70, ...log([own()], []) };
  const before = { water_cups: 0, weight: null, ...log([own()], []) };
  const after = { water_cups: 1, weight: null, ...log([own(), own('new')], []) };
  const r = keepBackupEdits(backup, before, after);
  return r.water_cups === 1 && r.weight === 70 && r.workouts.length === 2 && backup.workouts.length === 1;
});

// ───── 저장 진행 추적 ─────────────────────────────────
t('추적 · 겹친 저장이 모두 끝나야 대기 해제', () => {
  const s = createSaveTracker();
  s.begin('d'); s.begin('d'); s.end('d');
  const still = s.isPending('d');
  s.end('d');
  return still === true && s.isPending('d') === false && s.isPending('other') === false;
});
t('추적 · 조회 시작 뒤에 끝난 저장이 있으면 그 응답은 낡음', () => {
  const s = createSaveTracker();
  const before = s.mark();
  s.begin('d'); s.end('d');
  return s.isBusy('d', before) === true && s.isBusy('d', s.mark()) === false && s.isBusy('e', before) === false;
});

export function runWorkoutsSyncTests() {
  let pass = 0, fail = 0;
  const fails = [];
  for (const c of _cases) {
    try {
      if (c.fn()) pass++;
      else { fail++; fails.push(c.name); }
    } catch (e) {
      fail++;
      fails.push(c.name + ' [THROW: ' + (e && e.message) + ']');
    }
  }
  console.log('[workouts-sync-tests] pass=%d fail=%d total=%d', pass, fail, _cases.length);
  if (fails.length) console.warn('FAILS:\n  ' + fails.join('\n  '));
  return { pass, fail, total: _cases.length, fails };
}

if (typeof window !== 'undefined') {
  window.runWorkoutsSyncTests = runWorkoutsSyncTests;
}
