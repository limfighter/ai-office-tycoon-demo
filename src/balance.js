// 밸런스 숫자는 전부 이 파일에만 둔다 (CONTRIBUTING.md 머지 기준 5).
// 데모 길이 맞추기 (#26, 2026-12-13): 폰 플레이 테스트가 12분 37초였다. 손이 빨라도 돈이 병목이라
// 짧았고, 한 동작에 2초 넘게 걸리면 맡기는 손이 병목이 되어 길이가 급히 늘었다. 그래서 지시를 덜 자주,
// 더 크게(간격·시간·보상 ×1.5) 주고, 강화로 빨라지는 비율을 낮추고, 강화 값을 1.2배로 올렸다.
// 한 동작 1초·2초 페이스 모두 약 18~20분이다 (test/demo.test.js).
export const BALANCE = Object.freeze({
  // 사장님 지시(일감)가 새로 떨어지는 기본 간격
  spawnIntervalMs: 4500,
  // 강화를 한 단계 살 때마다 지시가 이 비율만큼 더 자주 온다: 간격 = 기본 / (1 + 비율 × 총 강화 단계)
  // 셋이 강해질수록 사장님이 더 많은 일을 맡긴다는 뜻이고, 일감이 모자라 강화가 헛돌지 않게 한다.
  spawnSpeedupPerUpgrade: 0.1,
  // 대기 중인 일감 최대 개수. 꽉 차면 자리가 날 때까지 다음 지시를 미룬다.
  maxQueue: 6,
  // 잘하는 종류의 일감을 맡기면 처리 시간이 이 배수만큼 빨라진다.
  specialtySpeedMultiplier: 2,
  // 일감 종류마다 이름 후보 개수 (문구는 strings 파일에 있다)
  jobVariants: 3,
  jobTypes: Object.freeze({
    plan: Object.freeze({ reward: 18, workMs: 12000 }), // 기획·보고
    code: Object.freeze({ reward: 23, workMs: 15000 }), // 코딩·버그
    field: Object.freeze({ reward: 15, workMs: 9000 }), // 현장·실측
  }),
  characters: Object.freeze({
    ponder: Object.freeze({ specialty: 'plan' }),
    stride: Object.freeze({ specialty: 'field' }),
    tinker: Object.freeze({ specialty: 'code' }),
  }),
  // 캐릭터별 강화. 비용 = 기본 × 배수^현재 단계 (반올림)
  upgrades: Object.freeze({
    // 처리 시간 × timeMultiplier^단계
    speed: Object.freeze({ maxLevel: 3, baseCost: 72, costGrowth: 2.6, timeMultiplier: 0.75 }),
    // 동시에 맡을 수 있는 일 = 1 + 단계
    slots: Object.freeze({ maxLevel: 3, baseCost: 216, costGrowth: 2.8 }),
  }),
  // 지시 기한: 맡기기 전 대기 시간에만 흐른다. 넘긴 뒤 맡기면 보상이 줄어든다.
  deadline: Object.freeze({ waitMs: 20000, bigMultiplier: 1.5, lateRewardMultiplier: 0.7 }),
  // 궁리 팀장: 한 번 사면 쉬는 사람에게 일을 자동으로 맡긴다 (강화 18단계에는 안 셈)
  autoAssign: Object.freeze({ cost: 300 }),
  // '더 큰 일': 셋의 강화 단계 합이 이만큼 되면 열린다. 데모판은 이 순간 끝난다.
  bigJobs: Object.freeze({
    unlockAtUpgradeLevels: 18,
    chance: 0.35, // 열린 뒤 새 지시가 큰 일일 확률
    rewardMultiplier: 4,
    workMultiplier: 2.5,
  }),
});
