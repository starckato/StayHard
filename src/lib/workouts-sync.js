// 큐록 · src/lib/workouts-sync.js
// daily_logs.workouts 저장 규칙 — 앱 저장이 서버에서 넣은 운동(AI·트레이너·Strava·파일)을
// 지우지 않고, 유저가 지운 것은 되살리지 않는다. (C-019, SPECS/2026-12-29-save-keeps-workouts)
//
// 용어
//   마커     서버가 넣은 항목의 식별자. _trainerAssignmentId 또는 _srcId (종류를 구분해 비교)
//   기준값   log._woBase. 서버에 있다고 마지막으로 확인한 workouts 의 깊은 복사본. DB 로 보내지 않음
//
// 병합은 추가만 한다. DOM·sb·localStorage 의존 없음.

const MARKER_FIELDS = ['_trainerAssignmentId', '_srcId'];

function markersOf(entry) {
  if (!entry || typeof entry !== 'object') return [];
  return MARKER_FIELDS.filter((f) => entry[f]).map((f) => f + ':' + entry[f]);
}

function markerSet(...lists) {
  return new Set(lists.flatMap((list) => (list || []).flatMap(markersOf)));
}

/** source 중 마커가 있고 known 에 없는 항목의 복사본. source 안의 중복 마커는 첫 항목만. */
function pickUnknown(source, known) {
  const seen = new Set(known);
  return cloneWorkouts(source).filter((entry) => {
    const markers = markersOf(entry);
    if (!markers.length || markers.some((m) => seen.has(m))) return false;
    markers.forEach((m) => seen.add(m));
    return true;
  });
}

/** 깊은 복사. null/undefined 는 []. */
export function cloneWorkouts(workouts) {
  return JSON.parse(JSON.stringify(workouts || []));
}

/** 이번 저장에 workouts 를 실어야 하는가. 기준값이 없으면 빈 캐시는 "모름"으로 보고 보내지 않는다. */
export function shouldSendWorkouts(workouts, base) {
  if (!base) return (workouts || []).length > 0;
  return JSON.stringify(workouts || []) !== JSON.stringify(base);
}

/**
 * 서버에만 있는 마커 항목을 캐시 목록 맨 뒤에 붙인다.
 * 기준값에 있는데 캐시에 없는 마커는 유저가 지웠거나 수정한 것이므로 붙이지 않는다.
 * @returns {{workouts: object[], added: object[]}} 전부 복사본
 */
export function mergeServerWorkouts(workouts, base, server) {
  const added = pickUnknown(server, markerSet(workouts, base));
  return { workouts: [...cloneWorkouts(workouts), ...cloneWorkouts(added)], added };
}

/**
 * 저장 실패 백업을 현재 캐시 위에 복원할 때 쓸 workouts 와 기준값.
 * 백업에 운동 편집이 없으면 현재 캐시를 유지하고, 있으면 편집을 살린 뒤 현재 캐시의 새 항목을 붙인다.
 * 기준값은 양쪽 마커를 모두 담는다. 유저가 지운 마커를 잃으면 다음 병합에서 부활한다.
 */
export function restoreBackupWorkouts(backup, current) {
  const cur = current || {};
  const hasCurrent = !!cur._woBase || (cur.workouts || []).length > 0;
  if (hasCurrent && !shouldSendWorkouts(backup.workouts, backup._woBase)) {
    return { workouts: cloneWorkouts(cur.workouts), _woBase: cur._woBase && cloneWorkouts(cur._woBase) };
  }
  const { workouts } = mergeServerWorkouts(backup.workouts, backup._woBase, cur.workouts);
  if (!backup._woBase) return { workouts, _woBase: cur._woBase && cloneWorkouts(cur._woBase) };
  return { workouts, _woBase: mergeServerWorkouts(backup._woBase, null, cur._woBase).workouts };
}

/**
 * 시작 복구가 또 실패했을 때 다시 남길 백업. 복구는 운동 외 컬럼을 캐시 우선으로 저장하므로,
 * 그대로 백업하면 원래 백업의 물·식단 편집이 사라진다. 복구 중 바뀐 컬럼과 운동만 새 값을 쓴다.
 */
export function keepBackupEdits(backup, before, after) {
  const changed = Object.keys(after).filter((k) => JSON.stringify(after[k]) !== JSON.stringify(before[k]));
  const updates = Object.fromEntries(changed.map((k) => [k, after[k]]));
  return { ...backup, ...updates, workouts: after.workouts, _woBase: after._woBase };
}

/**
 * 날짜별 저장 진행 추적. 저장 중이거나, 조회를 시작한 뒤 저장이 끝난 날짜는
 * 그 조회 응답이 낡았으므로 캐시를 덮으면 안 된다.
 */
export function createSaveTracker() {
  const active = new Map();
  const endedAt = new Map();
  let tick = 0;
  const isPending = (key) => (active.get(key) || 0) > 0;
  return {
    begin(key) { active.set(key, (active.get(key) || 0) + 1); },
    end(key) {
      active.set(key, Math.max(0, (active.get(key) || 0) - 1));
      endedAt.set(key, ++tick);
    },
    mark: () => tick,
    isPending,
    isBusy: (key, since) => isPending(key) || (endedAt.get(key) || 0) > since,
  };
}

/** 앱 전역 1개 — index.html 의 saveLog 와 캐시를 채우는 모듈이 공유. */
export const saveTracker = createSaveTracker();
