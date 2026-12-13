// 화면 프레임 사이에 흐른 시간을 게임 시간으로 바꾼다.
// 폰에서 앱을 내리거나 탭을 바꾸면 requestAnimationFrame이 멈춘다. 돌아오는 순간 멈춰 있던 시간을
// 한꺼번에 넣으면, 보지도 못한 사이에 기다리던 지시가 다 늦어 버린다. 그래서 한 프레임에 흐르는
// 시간에 상한을 둔다. 화면을 안 보는 동안 게임은 멈춘다(오프라인 진행 없음).
export const MAX_FRAME_MS = 250;

export function frameStep(lastMs, currentMs, maxMs = MAX_FRAME_MS) {
  const raw = currentMs - lastMs;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(raw, maxMs);
}
