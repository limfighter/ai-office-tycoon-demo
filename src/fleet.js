// 바다 창에 떠다니는 장비 자리. 종류·순서만으로 정해져서 같은 장비 목록이면
// 새로고침해도 같은 자리에 온다. 저장 데이터는 건드리지 않는다.
//
// 자리는 겹치지 않는 슬롯 격자(7열 × 4줄 + 아래 양쪽 2칸)에서 고른다.
// 슬롯 간격은 360×640 바다 창(332×270, 아이콘 30×30, bob 애니메이션 ±5px)에서도
// 아이콘이 서로 닿지 않을 만큼 띄웠고, 아래쪽 빈 영역(58%·75% 줄)까지 쓴다.
// 기지가 차지하는 아래 가운데에는 슬롯을 두지 않는다.
const COLS = [3, 16, 29, 42, 55, 68, 80]; // left %
const ROWS = [4, 22, 40, 58]; // top %
const SLOTS = [
  ...ROWS.flatMap((top) => COLS.map((left) => ({ left, top }))),
  { left: 3, top: 75 },
  { left: 80, top: 75 },
];

// items: [{ p: 종류 순서, k: 같은 종류 안 순서 }] → [{ left, top }] (%)
export function fleetSpots(items) {
  const used = new Set();
  return items.map(({ p, k }) => {
    // 종류·순서 해시에서 시작해 빈 슬롯이 나올 때까지 7칸씩 건너뛴다(슬롯 30개와 서로소).
    let slot = (p * 11 + k * 17 + p * k * 5) % SLOTS.length;
    while (used.has(slot)) slot = (slot + 7) % SLOTS.length;
    used.add(slot);
    const { left, top } = SLOTS[slot];
    // 격자로 보이지 않게 슬롯 안에서만 살짝 흔든다. 흔들림 폭은 이웃과 닿지 않는 범위다.
    return {
      left: left + (((p * 7 + k * 3) % 3) - 1),
      top: top + (((p * 5 + k * 11) % 3) - 1),
    };
  });
}
