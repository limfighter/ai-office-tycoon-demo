// 밸런스 숫자는 전부 이 파일에만 둔다 (CONTRIBUTING.md 머지 기준 5).

// ── 새 판: 심해 탐사 기지 (docs/design-v2.md) ─────────────────────
// 장비 비용 = 기본 × growth^보유 수. 생산은 보유 수에 비례하고, 이정표마다 그 장비만 ×2.
// 지금 쓰는 표. 정식판은 시작할 때 src/full/balance.js를 이어 붙인 표로 바꾼다(src/editionload.js).
// let으로 내보내서 바꾼 뒤에 읽는 쪽은 새 표를 본다.
export const DEMO_SEA = Object.freeze({
  costGrowth: 1.15,
  milestones: Object.freeze([25, 50, 100]),
  // 처음 손으로 한 번 누르면 받는 크레딧
  tapBase: 1,
  // 선체 단계마다 표본 판매가가 이만큼 오른다 (깊을수록 비싸다): ×(1 + 비율 × 단계)
  depthBonusPerHull: 0.1,
  // order: 화면 순서. unlockHull: 이 선체 단계에서 열림. demo: 데모판에서 살 수 있는지
  producers: Object.freeze({
    drone: Object.freeze({ cost: 15, rate: 0.5, unlockHull: 0, demo: true }),
    net: Object.freeze({ cost: 200, rate: 4, unlockHull: 1, demo: true }),
    crawler: Object.freeze({ cost: 3000, rate: 25, unlockHull: 3, demo: true }),
    sub: Object.freeze({ cost: 45000, rate: 160, unlockHull: 5, demo: true }),
    station: Object.freeze({ cost: 6e5, rate: 4000, unlockHull: 8, demo: false }),
    elevator: Object.freeze({ cost: 1.2e7, rate: 35000, unlockHull: 12, demo: false }),
    city: Object.freeze({ cost: 3e8, rate: 3e5, unlockHull: 16, demo: false }),
  }),
  // 선체 강화: 단계 n으로 가는 비용과 그 단계의 수심(m). requires: 귀환 상점에서 사야 하는 설계도
  hull: Object.freeze([
    Object.freeze({ depth: 0, cost: 0 }),
    Object.freeze({ depth: 50, cost: 150 }),
    Object.freeze({ depth: 120, cost: 1000 }),
    Object.freeze({ depth: 200, cost: 6000 }),
    Object.freeze({ depth: 350, cost: 30000 }),
    Object.freeze({ depth: 500, cost: 90000 }),
    Object.freeze({ depth: 650, cost: 450000 }),
    Object.freeze({ depth: 800, cost: 1.3e6 }), // #137 5번: 650~800m가 느려 160만→130만, 대신 1,000m를 600만→700만으로 옮겨 전체 길이는 유지
    Object.freeze({ depth: 1000, cost: 7e6, requires: 'pressureHull' }),
  ]),
  // 구역: 이 수심부터 시작
  zones: Object.freeze([
    Object.freeze({ id: 'sunlit', from: 0 }),
    Object.freeze({ id: 'twilight', from: 200 }),
    Object.freeze({ id: 'midnight', from: 1000 }),
    Object.freeze({ id: 'abyss', from: 4000 }),
    Object.freeze({ id: 'trench', from: 6000 }),
  ]),
  // 일회성 연구. effect: 어떤 배수를 바꾸는지
  research: Object.freeze({
    propeller: Object.freeze({ cost: 120, unlockHull: 0, effect: Object.freeze({ producer: 'drone', mult: 2 }) }),
    claw: Object.freeze({ cost: 300, unlockHull: 1, effect: Object.freeze({ tapMult: 2, tapShare: 0.05 }) }),
    coating: Object.freeze({ cost: 1500, unlockHull: 2, effect: Object.freeze({ producer: 'net', mult: 2 }) }),
    autopilot: Object.freeze({ cost: 2000, unlockHull: 3, effect: Object.freeze({ autoTapsPerSec: 4 }) }),
    drill: Object.freeze({ cost: 20000, unlockHull: 4, effect: Object.freeze({ producer: 'crawler', mult: 2 }) }),
    sonar: Object.freeze({ cost: 30000, unlockHull: 4, effect: Object.freeze({ discoveryMult: 2 }) }),
    contract: Object.freeze({ cost: 80000, unlockHull: 5, effect: Object.freeze({ allMult: 1.5 }) }),
    floodlight: Object.freeze({ cost: 300000, unlockHull: 6, effect: Object.freeze({ producer: 'sub', mult: 2 }) }),
  }),
  // 갈래 선택: 구역마다 둘 중 하나. 귀환하면 다시 고른다
  // 햇빛층 갈래는 첫 선체 강화(50m)에서 바로 열어, 처음 1~2분 안에 한 번은 골라 보게 한다
  branches: Object.freeze({
    sunlit: Object.freeze({
      unlockHull: 1,
      options: Object.freeze({
        swarm: Object.freeze({ producer: 'drone', mult: 3 }),
        market: Object.freeze({ allMult: 1.5 }),
      }),
    }),
    twilight: Object.freeze({
      unlockHull: 5,
      options: Object.freeze({
        heavy: Object.freeze({ producer: 'crawler', mult: 3 }),
        fleet: Object.freeze({ producer: 'net', mult: 4 }),
      }),
    }),
  }),
  // 자리를 비운 동안: 초당 수입 × 효율, 최대 시간까지
  // reportMinMs: 이만큼 넘게 비웠다 돌아오면 자막 대신 돌아온 보고서 카드로 크게 보여 준다(#245)
  offline: Object.freeze({ efficiency: 0.5, capMs: 12 * 60 * 60_000, minMs: 60_000, reportMinMs: 10 * 60_000 }),
  // 데모판은 이 선체 단계(1,000m 심해층)에 닿으면 끝난다
  demoEndHull: 8,
  // 귀환(리셋): 650m에 닿으면 열린다(#227 첫 귀환 당기기: 800m·7단계 → 650m·6단계). 받는 탐사 기록 = floor(sqrt(이번 잠수에서 번 크레딧 / divisor)).
  // 650m에 닿자마자 돌아가면 약 5개, 800m까지 더 버티면 약 9~10개까지 늘지만 점점 덜 는다. 쓰지 않은 기록은 하나에 생산 +10%.
  records: Object.freeze({ openHull: 6, divisor: 4e4, bonusPerRecord: 0.1 }),
  // 기지 설계도: 탐사 기록으로 사는 영구 강화. 내압 선체가 있어야 1,000m로 내려간다
  blueprints: Object.freeze({
    pressureHull: Object.freeze({ cost: 3, effect: Object.freeze({}) }),
    droneStart: Object.freeze({ cost: 2, effect: Object.freeze({ startOwned: Object.freeze({ drone: 10 }) }) }),
    autopilotStart: Object.freeze({ cost: 3, effect: Object.freeze({ startResearch: 'autopilot' }) }),
    offlinePlus: Object.freeze({ cost: 2, effect: Object.freeze({ offlineEfficiency: 0.25 }) }),
  }),
  // 생물 발견: 가끔 빛나는 생물이 지나가고, 누르면 잠깐 생산이 늘고 도감에 남는다.
  // 첫 3분에 볼 것이 있어야 해서 첫 생물은 20초에, 처음 몇 마리는 짧은 간격(warmup)으로 보여 준다.
  // warmup을 지나면 55~95초 간격(음파 탐지기는 간격을 줄인다). 놓쳐도 벌칙은 없다.
  // 한 구역 도감을 다 채우면 전체 생산 +10%가 영구로 붙는다.
  discovery: Object.freeze({
    firstMs: 20_000, warmup: Object.freeze({ count: 5, gapMinMs: 26_000, gapMaxMs: 38_000 }),
    gapMinMs: 55_000, gapMaxMs: 95_000, visibleMs: 14_000,
    boostMs: 30_000, boostMult: 2, codexZoneBonus: 0.1,
  }),
  // 보상형 광고(CrazyGames 정식 공개)를 끝까지 보면 주는 생산 강화: 2분 ×2(발견 보너스와 같은 state.boostMs).
  // 남은 시간이 이 값보다 짧을 때만 채우고 누적하지 않는다(Math.max, sea.js의 grantRewardBoost).
  rewardedAd: Object.freeze({ boostMs: 120_000 }),
  // 구역별 생물. 데모는 위 세 구역, 정식판에서 아래 구역이 늘어난다
  creatures: Object.freeze({
    moonJelly: 'sunlit', silverShoal: 'sunlit', seaTurtle: 'sunlit', sunfish: 'sunlit',
    lanternfish: 'twilight', glassSquid: 'twilight', hatchetfish: 'twilight', siphonophore: 'twilight',
    anglerfish: 'midnight', gulperEel: 'midnight', vampireSquid: 'midnight', dumbo: 'midnight',
  }),
});

export let SEA = DEMO_SEA;
export function setSea(table) {
  SEA = table;
}
