// 화면 프레임 사이에 흐른 시간을 게임 시간으로 바꾼다.
// 폰에서 앱을 내리거나 탭을 바꾸면 requestAnimationFrame이 멈춘다. 그 시간을 한 프레임에 몰아 넣지 않고
// 상한을 둔다. 안 보이던 동안의 수입은 화면이 따로 '자리 비운 동안'으로 계산한다(sea.js applyOffline).
export const MAX_FRAME_MS = 250;

export function frameStep(lastMs, currentMs, maxMs = MAX_FRAME_MS) {
  const raw = currentMs - lastMs;
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(raw, maxMs);
}
