// 큐록 · src/lib/import-merge.js
// Strava·파일로 가져온 오늘 활동을 캐시 기록에 합치는 규칙 (C-022, SPECS/2026-12-31-import-keeps-edits).
// 추가만 한다. 유저의 편집은 그대로 두고, 유저가 지운 활동은 되살리지 않는다.
//
// 기준값 = 서버에 있다고 확인한 workouts 의 복사본. _loadedSnap.workouts, _woBase(있을 때만).

const copy = (value) => JSON.parse(JSON.stringify(value));

/**
 * 기록과 기준값에 있는 가져온 활동의 _srcId 목록 (중복 제거).
 * @param {object[]} [serverWorkouts] 요청 전에 읽은 서버 workouts. 캐시에서 지웠지만 아직 저장되지 않은 활동을 알아낸다.
 */
export function importedWorkoutIds(log, serverWorkouts) {
  const { workouts, _loadedSnap, _woBase } = log || {};
  const all = [workouts, _loadedSnap && _loadedSnap.workouts, _woBase, serverWorkouts].flatMap((list) => list || []);
  return [...new Set(all.map((w) => w && w._srcId).filter(Boolean))];
}

/**
 * 서버에만 있는 새 활동을 맨 뒤에 붙인 필드들. 붙일 것이 없으면 null.
 * 기준값도 함께 갱신한다. 빠뜨리면 유저가 그 활동을 지워도 저장할 변경으로 잡히지 않는다.
 * @param {string[]} idsBefore 가져오기 요청 전의 importedWorkoutIds 결과
 * @returns {{workouts: object[], _woBase?: object[], _loadedSnap?: object}|null} 기존 기록에 대입할 필드
 */
export function mergeImportedWorkouts(log, serverWorkouts, idsBefore) {
  if (!log) return null;
  const seen = new Set([...(idsBefore || []), ...importedWorkoutIds(log)]);
  const added = (serverWorkouts || []).filter((w) => {
    if (!w || !w._srcId || seen.has(w._srcId)) return false;
    seen.add(w._srcId);
    return true;
  });
  if (!added.length) return null;
  const append = (list) => [...(list || []), ...copy(added)];
  const snap = log._loadedSnap;
  return {
    workouts: append(log.workouts),
    ...(log._woBase && { _woBase: append(log._woBase) }),
    ...(snap && { _loadedSnap: { ...snap, workouts: append(snap.workouts) } }),
  };
}
