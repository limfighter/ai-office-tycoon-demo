// 게임 규칙. 화면과 시계를 모르는 순수 모듈이라 테스트로 확인할 수 있다.
// 시간은 tick(state, dtMs)로만 흐른다.
import { BALANCE } from './balance.js';
import { nextRandom, randomInt } from './rng.js';

export const CHARACTER_IDS = Object.freeze(['ponder', 'stride', 'tinker']);
export const UPGRADE_KINDS = Object.freeze(['speed', 'slots']);

// demo: true면 '더 큰 일'이 열리는 순간 데모가 끝난다 (설정은 src/edition.js)
export function createGame({ seed = 1, demo = false, balance = BALANCE } = {}) {
  const characters = {};
  for (const id of Object.keys(balance.characters)) {
    characters[id] = { work: [], levels: { speed: 0, slots: 0 } };
  }
  return {
    money: 0,
    timeMs: 0,
    spawnTimerMs: 0,
    nextJobId: 1,
    rngState: seed >>> 0,
    queue: [],
    characters,
    stats: { jobsDone: 0, earned: 0, spent: 0 },
    demo: Boolean(demo),
    unlocks: { bigJobs: false },
    auto: { owned: false, on: false },
    demoEnded: false,
  };
}

export function isSpecialty(job, charId, balance = BALANCE) {
  return balance.characters[charId]?.specialty === job.type;
}

// 이 캐릭터가 이 일감을 맡으면 걸리는 시간 (속도 강화 단계 반영)
export function workDuration(job, charId, levels = { speed: 0 }, balance = BALANCE) {
  const base = balance.jobTypes[job.type].workMs * (job.big ? balance.bigJobs.workMultiplier : 1);
  const special = isSpecialty(job, charId, balance) ? balance.specialtySpeedMultiplier : 1;
  return (base / special) * balance.upgrades.speed.timeMultiplier ** levels.speed;
}

export function slotsOf(ch) {
  return 1 + ch.levels.slots;
}

export function isFull(ch) {
  return ch.work.length >= slotsOf(ch);
}

export function totalUpgradeLevels(state) {
  return Object.values(state.characters).reduce((n, ch) => n + ch.levels.speed + ch.levels.slots, 0);
}

export function spawnInterval(state, balance = BALANCE) {
  return balance.spawnIntervalMs / (1 + balance.spawnSpeedupPerUpgrade * totalUpgradeLevels(state));
}

function spawnJob(state, balance) {
  const types = Object.keys(balance.jobTypes);
  const type = types[randomInt(state, types.length)];
  const variant = randomInt(state, balance.jobVariants);
  const big = state.unlocks.bigJobs && nextRandom(state) < balance.bigJobs.chance;
  const job = {
    id: state.nextJobId++,
    type,
    variant,
    reward: balance.jobTypes[type].reward * (big ? balance.bigJobs.rewardMultiplier : 1),
    waitedMs: 0,
  };
  if (big) job.big = true;
  state.queue.push(job);
  return job;
}

// 지시 기한(ms). 큰 일은 조금 더 길다.
export function deadlineOf(job, balance = BALANCE) {
  return balance.deadline.waitMs * (job.big ? balance.deadline.bigMultiplier : 1);
}

// 기한까지 남은 시간. 음수면 이미 늦었다.
export function timeLeftMs(job, balance = BALANCE) {
  return deadlineOf(job, balance) - (job.waitedMs ?? 0);
}

// 끝냈을 때 받는 돈. 늦게 맡긴 일은 줄어들고, 0 아래로는 안 간다.
export function payoutOf(job, balance = BALANCE) {
  const late = job.late || timeLeftMs(job, balance) < 0;
  return Math.max(0, Math.round(job.reward * (late ? balance.deadline.lateRewardMultiplier : 1)));
}

// 시간을 dtMs만큼 흘린다. 일어난 일을 이벤트 목록으로 돌려준다.
export function tick(state, dtMs, balance = BALANCE) {
  const events = [];
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  if (dt === 0 || state.demoEnded) return events;
  state.timeMs += dt;

  // 0) 아직 아무도 안 맡은 지시는 기한이 흐른다.
  for (const job of state.queue) job.waitedMs = (job.waitedMs ?? 0) + dt;

  // 1) 맡은 일의 타이머를 줄이고, 끝난 일은 정산한다.
  for (const [charId, ch] of Object.entries(state.characters)) {
    if (ch.work.length === 0) continue;
    const still = [];
    for (const w of ch.work) {
      w.remainingMs -= dt;
      if (w.remainingMs > 0) {
        still.push(w);
        continue;
      }
      const pay = payoutOf(w.job, balance);
      state.money += pay;
      state.stats.jobsDone += 1;
      state.stats.earned += pay;
      events.push({ type: 'completed', charId, job: w.job });
    }
    ch.work = still;
  }

  // 2) 사장님 지시가 일정 간격으로 떨어진다. 대기열이 꽉 차면 자리가 날 때까지 기다린다.
  const interval = spawnInterval(state, balance);
  state.spawnTimerMs += dt;
  while (state.spawnTimerMs >= interval) {
    if (state.queue.length >= balance.maxQueue) {
      state.spawnTimerMs = interval;
      break;
    }
    state.spawnTimerMs -= interval;
    events.push({ type: 'spawned', job: spawnJob(state, balance) });
  }

  // 3) 궁리 팀장을 샀고 켜 두었으면, 쉬는 사람에게 일을 나눠 준다.
  if (state.auto.on) events.push(...autoAssign(state, balance));
  return events;
}

// 쉬는(맡은 일이 하나도 없는) 사람에게 먼저 잘하는 일 중 가장 오래 기다린 것을 맡기고,
// 그래도 쉬는 사람이 있으면 남은 일 중 가장 오래 기다린 것을 맡긴다. 남는 동시 처리 칸은 손으로 채우게 둔다.
export function autoAssign(state, balance = BALANCE) {
  const events = [];
  const idle = () => Object.keys(state.characters).filter((id) => state.characters[id].work.length === 0);
  const give = (job, charId) => {
    if (assignJob(state, job.id, charId, balance).ok) events.push({ type: 'auto-assigned', charId, job });
  };
  for (const charId of idle()) {
    const job = state.queue.find((j) => isSpecialty(j, charId, balance));
    if (job) give(job, charId);
  }
  for (const charId of idle()) {
    if (state.queue.length === 0) break;
    give(state.queue[0], charId);
  }
  return events;
}

export function autoAssignOffer(state, balance = BALANCE) {
  const cost = balance.autoAssign.cost;
  if (state.auto.owned) return { ok: false, reason: 'owned', cost };
  if (state.demoEnded) return { ok: false, reason: 'demo-ended', cost };
  if (state.money < cost) return { ok: false, reason: 'money', cost };
  return { ok: true, cost };
}

export function buyAutoAssign(state, balance = BALANCE) {
  const offer = autoAssignOffer(state, balance);
  if (!offer.ok) return offer;
  state.money -= offer.cost;
  state.stats.spent += offer.cost;
  state.auto.owned = true;
  state.auto.on = true;
  return offer;
}

export function setAutoAssign(state, on) {
  if (!state.auto.owned || state.demoEnded) return { ok: false, reason: state.auto.owned ? 'demo-ended' : 'not-owned' };
  state.auto.on = Boolean(on);
  return { ok: true, on: state.auto.on };
}

// 대기 중인 일감을 자리가 남은 캐릭터에게 맡긴다.
export function assignJob(state, jobId, charId, balance = BALANCE) {
  if (state.demoEnded) return { ok: false, reason: 'demo-ended' };
  const ch = state.characters[charId];
  if (!ch) return { ok: false, reason: 'no-character' };
  if (isFull(ch)) return { ok: false, reason: 'busy' };
  const index = state.queue.findIndex((j) => j.id === jobId);
  if (index === -1) return { ok: false, reason: 'no-job' };
  const [job] = state.queue.splice(index, 1);
  if (timeLeftMs(job, balance) < 0) job.late = true;
  const totalMs = workDuration(job, charId, ch.levels, balance);
  ch.work.push({ job, totalMs, remainingMs: totalMs });
  return { ok: true, totalMs };
}

// 가장 먼저 맡은 일의 진행률 (0~1)
export function progressOf(ch) {
  const w = ch.work[0];
  if (!w) return 0;
  return Math.min(1, Math.max(0, 1 - w.remainingMs / w.totalMs));
}

// ── 강화 상점 ─────────────────────────────────────────────

export function upgradeCost(kind, level, balance = BALANCE) {
  const u = balance.upgrades[kind];
  return Math.round(u.baseCost * u.costGrowth ** level);
}

// 지금 살 수 있는지, 얼마인지, 사면 무엇이 바뀌는지
export function upgradeOffer(state, charId, kind, balance = BALANCE) {
  const ch = state.characters[charId];
  const u = balance.upgrades[kind];
  if (!ch || !u) return { ok: false, reason: 'unknown' };
  const level = ch.levels[kind];
  if (level >= u.maxLevel) return { ok: false, reason: 'max', level, maxLevel: u.maxLevel };
  const cost = upgradeCost(kind, level, balance);
  const next = { ...ch.levels, [kind]: level + 1 };
  let before;
  let after;
  if (kind === 'speed') {
    // 잘하는 일 기준으로 처리 시간이 어떻게 바뀌는지
    const job = { type: balance.characters[charId].specialty };
    before = workDuration(job, charId, ch.levels, balance);
    after = workDuration(job, charId, next, balance);
  } else {
    before = 1 + level;
    after = 2 + level;
  }
  const detail = { level, maxLevel: u.maxLevel, cost, before, after };
  // 데모가 끝나면 화면에 값은 그대로 보이되 살 수는 없다
  if (state.demoEnded) return { ok: false, reason: 'demo-ended', ...detail };
  const affordable = state.money >= cost;
  return { ok: affordable, reason: affordable ? null : 'money', ...detail };
}

export function buyUpgrade(state, charId, kind, balance = BALANCE) {
  const offer = upgradeOffer(state, charId, kind, balance);
  if (!offer.ok) return offer;
  state.money -= offer.cost;
  state.stats.spent += offer.cost;
  state.characters[charId].levels[kind] += 1;
  // 강화가 다 모이면 사장님이 '더 큰 일'을 맡기기 시작한다
  if (!state.unlocks.bigJobs && totalUpgradeLevels(state) >= balance.bigJobs.unlockAtUpgradeLevels) {
    state.unlocks.bigJobs = true;
    if (state.demo) state.demoEnded = true;
    return { ...offer, unlocked: 'bigJobs', demoEnded: state.demoEnded };
  }
  return offer;
}

// '더 큰 일'까지 남은 강화 단계
export function bigJobProgress(state, balance = BALANCE) {
  const need = balance.bigJobs.unlockAtUpgradeLevels;
  return { have: Math.min(need, totalUpgradeLevels(state)), need, unlocked: state.unlocks.bigJobs };
}
