// 수심에 따라 바다 색이 끊기지 않고 이어지게 한다 (구역 경계에서만 바뀌지 않게).
// 화면 연출용 색이라 밸런스 숫자가 아니다.
const STOPS = [
  // 수심, 위 색, 아래 색, 먼 지형, 중간 지형, 가까운 바닥
  [0, '#2f8fd0', '#155f99', '#1d6fa8', '#13507f', '#0d3a5e'],
  [200, '#165684', '#0b3157', '#124a78', '#0c3659', '#072640'],
  [500, '#0e3a64', '#06203d', '#0d3558', '#082540', '#041829'],
  [800, '#0a2546', '#031226', '#0b2441', '#05172b', '#020c18'],
  [1000, '#06142b', '#01060f', '#0a1a33', '#040d1c', '#01050b'],
];

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const mix = (a, b, k) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * k));

export function seaColors(depth) {
  const d = Math.max(0, Math.min(STOPS[STOPS.length - 1][0], Number(depth) || 0));
  let i = 0;
  while (i < STOPS.length - 2 && d > STOPS[i + 1][0]) i++;
  const [d0, ...a] = STOPS[i];
  const [d1, ...b] = STOPS[i + 1];
  const k = d1 === d0 ? 0 : (d - d0) / (d1 - d0);
  const [top, bot, far, mid, near] = a.map((c, j) => mix(c, b[j], k));
  return { top, bot, far, mid, near };
}

// 지금 구역 안에서 얼마나 내려왔는지 (0 = 구역 입구, 1 = 다음 구역 바로 위)
export function zoneProgress(depth, zones, maxDepth) {
  let from = 0;
  let to = maxDepth;
  for (let i = 0; i < zones.length; i++) {
    if (depth >= zones[i].from) {
      from = zones[i].from;
      to = zones[i + 1]?.from ?? maxDepth;
    }
  }
  return to > from ? Math.max(0, Math.min(1, (depth - from) / (to - from))) : 1;
}
