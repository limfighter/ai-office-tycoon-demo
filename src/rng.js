// 시드가 같으면 같은 순서로 나오는 작은 난수기 (mulberry32).
// 상태가 정수 하나라 나중에 세이브 코드에 그대로 넣을 수 있다.
export function nextRandom(state) {
  let t = (state.rngState = (state.rngState + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randomInt(state, n) {
  return Math.floor(nextRandom(state) * n);
}
