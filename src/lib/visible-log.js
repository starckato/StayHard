// 큐록 · src/lib/visible-log.js
// 전역 log 가 항상 화면 날짜(selectedKey)를 가리키게 하는 선택 규칙 (C-020).
//
// loadLog(key) 는 어느 날짜를 읽든 전역 log 를 그 날짜로 바꾼다. 전날·오늘을 함께 읽는
// 동안 log 가 다른 날짜로 남으면, 편집이 엉뚱한 날짜에 저장되거나 사라진다.
//
// window 의존 없는 pure 함수 — node-runner 단위 테스트 가능.

/** 화면에 보여줄 기록. 화면 날짜가 캐시에 없으면 fallback(호출 전 log)을 유지. */
export function pickVisibleLog(logCache, selectedKey, fallback) {
  return (logCache && logCache[selectedKey]) || fallback;
}

/** 날짜를 못 읽었을 때 되돌아갈 날짜: 이전 날짜 → 오늘 → null(되돌리지 않음). */
export function pickReturnKey(logCache, prevKey, todayKey) {
  if (!logCache) return null;
  if (logCache[prevKey]) return prevKey;
  return logCache[todayKey] ? todayKey : null;
}
