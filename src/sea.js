// 심해 탐사 기지 규칙 (docs/design-v2.md). 화면과 시계를 모르는 순수 모듈이다.
// 시간은 tickSea(state, dtMs)로만 흐른다. 숫자는 전부 src/balance.js의 SEA에 있다.
import { SEA } from './balance.js';
import { nextRandom } from './rng.js';

export const PRODUCER_IDS = Object.freeze(Object.keys(SEA.producers));
export const RESEARCH_IDS = Object.freeze(Object.keys(SEA.research));
export const BRANCH_ZONES = Object.freeze(Object.keys(SEA.branches));
export const CREATURE_IDS = Object.freeze(Object.keys(SEA.creatures));
export const BLUEPRINT_IDS = Object.freeze(Object.keys(SEA.blueprints));

export function createSea({ seed = 1, demo = false, b = SEA } = {}) {
  return {
    kind: 'sea',
    timeMs: 0,
    rngState: seed >>> 0,
    credits: 0,
    // 이번 잠수에서 번 크레딧(귀환 보상 계산용)과 전체 누적
    runEarned: 0,
    totalEarned: 0,
    taps: 0,
    owned: Object.fromEntries(Object.keys(b.producers).map((id) => [id, 0])),
    hull: 0,
    research: [],
    branches: {},
    // 귀환(리셋)에서 쓰는 값. 규칙은 새 판 4에서 붙는다
    records: 0,
    blueprints: [],
    returns: 0,
    // 생물 발견(새 판 3)
    codex: [],
    boostMs: 0,
    // 지금 지나가는 생물 { id, untilMs }와 다음 생물이 나올 게임 시각, 지금까지 지나간 마릿수(warmup 판단용)
    creature: null,
    nextCreatureMs: b.discovery?.firstMs ?? 0,
    creaturesSeen: 0,
    demo: Boolean(demo),
    demoEnded: false,
    ...fullFields(),
  };
}

// 정식판 장치(docs/full-edition.md 3·4절)가 쓰는 칸. 규칙은 #107·#108에서 붙는다.
// 데모에서도 같은 모양으로 들고 있어야 데모 저장을 정식판에서 그대로 이어 갈 수 있다.
export const CREW_IDS = Object.freeze(['ponder', 'stride', 'tinker']);
export const CREW_POSTS = Object.freeze(['lab', 'watch', 'shop', 'helm']);
export function fullFields() {
  return {
    // 승무원마다 앉은 자리(없으면 null)와 이동이 끝나는 게임 시각
    crew: Object.fromEntries(CREW_IDS.map((id) => [id, { post: null, readyMs: 0 }])),
    // 전진 기지: 열렸는지, 다음 귀환 때 어디서 시작할지
    outpost: { open: false, startAt: 'surface', run: 'surface' },
    // 신호 추적: 모은 조각, 자동 삼각측량 진행(0~1), 다음 고리가 나올 게임 시각(null이면 아직 안 열림)
    signal: { fragments: 0, auto: 0, nextMs: null },
    // 엔딩에 닿은 게임 시각
    ending: null,
  };
}

const hasResearch = (state, id) => state.research.includes(id);

// 지금 켜진 효과 목록 (연구 + 고른 갈래)
function effects(state, b = SEA) {
  const list = state.research.map((id) => b.research[id]?.effect).filter(Boolean);
  list.push(...crewEffects(state, b));
  for (const [zone, pick] of Object.entries(state.branches)) {
    const e = b.branches[zone]?.options[pick];
    if (e) list.push(e);
  }
  return list;
}

// 보유 수 이정표로 붙는 배수: 넘은 이정표 하나마다 ×2
export function milestoneMult(count, b = SEA) {
  return 2 ** b.milestones.filter((m) => count >= m).length;
}

export function nextMilestone(count, b = SEA) {
  return b.milestones.find((m) => count < m) ?? null;
}

// 모든 생산에 곱하는 배수: 수심 보너스 × 전체 연구 × 탐사 기록(새 판 4)
export function globalMult(state, b = SEA) {
  let m = 1 + b.depthBonusPerHull * state.hull;
  for (const e of effects(state, b)) if (e.allMult) m *= e.allMult;
  if (b.records) m *= 1 + b.records.bonusPerRecord * state.records;
  if (b.discovery) m *= 1 + b.discovery.codexZoneBonus * completeZones(state, b).length;
  return m;
}

// 장비 한 종류의 초당 생산 (배수 모두 반영)
export function producerRate(state, id, b = SEA) {
  const p = b.producers[id];
  const n = state.owned[id] ?? 0;
  if (!p || n === 0) return 0;
  let m = milestoneMult(n, b);
  for (const e of effects(state, b)) if (e.producer === id) m *= e.mult;
  return p.rate * n * m * globalMult(state, b);
}

// 장비만의 초당 수입 (자동 운항, 생물 발견 효과 빼고)
export function baseIncome(state, b = SEA) {
  return Object.keys(b.producers).reduce((sum, id) => sum + producerRate(state, id, b), 0);
}

// 손으로 한 번 누르면 받는 크레딧: 기본 × 집게 배수 × 수심 보너스 + 초당 수입의 일부
export function tapValue(state, b = SEA) {
  let mult = 1;
  let share = 0;
  for (const e of effects(state, b)) {
    if (e.tapMult) mult *= e.tapMult;
    if (e.tapShare) share += e.tapShare;
  }
  return b.tapBase * mult * (1 + b.depthBonusPerHull * state.hull) + share * baseIncome(state, b);
}

export function autoTapsPerSec(state, b = SEA) {
  return effects(state, b).reduce((n, e) => n + (e.autoTapsPerSec ?? 0), 0);
}

// 화면에 보이는 초당 수입 (자동 운항 포함, 발견 효과 포함)
export function incomePerSec(state, b = SEA) {
  const raw = baseIncome(state, b) + autoTapsPerSec(state, b) * tapValue(state, b);
  return raw * boostMult(state, b);
}

// 초당 수입 가운데 자동 운항이 벌어 오는 몫 (0~1)
export function autopilotShare(state, b = SEA) {
  const auto = autoTapsPerSec(state, b) * tapValue(state, b);
  const total = baseIncome(state, b) + auto;
  return total > 0 ? auto / total : 0;
}

export function boostMult(state, b = SEA) {
  return state.boostMs > 0 && b.discovery ? b.discovery.boostMult : 1;
}

function earn(state, amount) {
  state.credits += amount;
  state.runEarned += amount;
  state.totalEarned += amount;
}

export function tap(state, b = SEA) {
  if (state.demoEnded) return { ok: false, reason: 'demo-ended' };
  const value = tapValue(state, b) * boostMult(state, b);
  earn(state, value);
  state.taps += 1;
  return { ok: true, value };
}

export function tickSea(state, dtMs, b = SEA) {
  const events = [];
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  if (dt === 0 || state.demoEnded) return events;
  state.timeMs += dt;
  earn(state, incomePerSec(state, b) * (dt / 1000));
  if (state.boostMs > 0) state.boostMs = Math.max(0, state.boostMs - dt);
  if (b.discovery) tickCreature(state, events, b);
  if (b.signal) tickSignal(state, events, b);
  return events;
}

// ── 생물 발견 ──────────────────────────────────────────

function discoveryMult(state, b) {
  return effects(state, b).reduce((m, e) => m * (e.discoveryMult ?? 1), 1);
}

function scheduleNext(state, b) {
  const d = b.discovery;
  // 처음 몇 마리는 짧은 간격으로: 첫 3분 안에 생물을 여러 번 만나게 한다
  const w = d.warmup;
  const warm = Boolean(w) && (state.creaturesSeen ?? 0) < w.count;
  const gapMin = warm ? w.gapMinMs : d.gapMinMs;
  const gapMax = warm ? w.gapMaxMs : d.gapMaxMs;
  const gap = gapMin + nextRandom(state) * (gapMax - gapMin);
  state.nextCreatureMs = state.timeMs + gap / discoveryMult(state, b);
}

// 지금까지 내려간 구역의 생물 중에서 고른다. 도감에 없는 것을 먼저 보여 준다
function pickCreature(state, b) {
  const order = b.zones.map((z) => z.id);
  const reached = order.indexOf(zoneOf(state, b));
  const pool = Object.keys(b.creatures).filter((id) => order.indexOf(b.creatures[id]) <= reached);
  const fresh = pool.filter((id) => !state.codex.includes(id));
  const from = fresh.length ? fresh : pool;
  return from[Math.floor(nextRandom(state) * from.length)];
}

function tickCreature(state, events, b) {
  if (state.creature) {
    if (state.timeMs >= state.creature.untilMs) {
      events.push({ type: 'creature-gone', id: state.creature.id });
      state.creature = null;
      scheduleNext(state, b);
    }
    return;
  }
  state.nextCreatureMs ??= b.discovery.firstMs;
  if (state.timeMs < state.nextCreatureMs) return;
  const id = pickCreature(state, b);
  state.creature = { id, untilMs: state.timeMs + b.discovery.visibleMs };
  state.creaturesSeen = (state.creaturesSeen ?? 0) + 1;
  events.push({ type: 'creature', id });
}

// 지나가는 생물을 눌렀을 때: 잠깐 생산이 늘고, 처음 보면 도감에 남는다
export function catchCreature(state, b = SEA) {
  const c = state.creature;
  if (!c || !b.discovery || state.demoEnded) return { ok: false, reason: 'none' };
  const zone = b.creatures[c.id];
  const isNew = !state.codex.includes(c.id);
  if (isNew) state.codex.push(c.id);
  const boostTime = effects(state, b).reduce((m, e) => m * (e.boostTimeMult ?? 1), 1);
  state.boostMs = Math.max(state.boostMs, b.discovery.boostMs * boostTime);
  state.creature = null;
  scheduleNext(state, b);
  const zoneDone = isNew && completeZones(state, b).includes(zone);
  return { ok: true, id: c.id, zone, isNew, zoneDone };
}

// 도감을 다 채운 구역 목록
export function completeZones(state, b = SEA) {
  if (!b.creatures) return [];
  const zones = [...new Set(Object.values(b.creatures))];
  return zones.filter((z) => Object.keys(b.creatures).every((id) => b.creatures[id] !== z || state.codex.includes(id)));
}

// ── 장비 ───────────────────────────────────────────────

export function isProducerUnlocked(state, id, b = SEA) {
  const p = b.producers[id];
  return Boolean(p) && state.hull >= p.unlockHull && (!state.demo || p.demo);
}

// 지금 count대를 한꺼번에 사는 비용: 기본 × g^n × (g^count − 1)/(g − 1)
export function producerCost(state, id, count = 1, b = SEA) {
  const p = b.producers[id];
  const g = b.costGrowth;
  const n = state.owned[id] ?? 0;
  return Math.ceil(p.cost * g ** n * (g ** count - 1) / (g - 1));
}

// 가진 돈으로 살 수 있는 최대 대수
export function maxAffordable(state, id, b = SEA) {
  const p = b.producers[id];
  const g = b.costGrowth;
  const n = state.owned[id] ?? 0;
  const k = Math.floor(Math.log((state.credits * (g - 1)) / (p.cost * g ** n) + 1) / Math.log(g));
  let count = Math.max(0, k);
  // 올림 오차로 하나 넘칠 수 있다
  while (count > 0 && producerCost(state, id, count, b) > state.credits) count--;
  return count;
}

// count: 숫자 또는 'max'. 사면 초당 수입이 얼마나 늘고, 본전 찾는 데 몇 초인지 같이 돌려준다
export function producerOffer(state, id, count = 1, b = SEA) {
  if (!b.producers[id]) return { ok: false, reason: 'unknown' };
  if (!isProducerUnlocked(state, id, b)) return { ok: false, reason: 'locked', unlockHull: b.producers[id].unlockHull };
  const want = count === 'max' ? Math.max(1, maxAffordable(state, id, b)) : count;
  const cost = producerCost(state, id, want, b);
  const before = producerRate(state, id, b);
  state.owned[id] += want;
  const after = producerRate(state, id, b);
  state.owned[id] -= want;
  const gain = after - before;
  const detail = { id, count: want, cost, gain, payback: gain > 0 ? cost / gain : Infinity, owned: state.owned[id] };
  if (state.demoEnded) return { ok: false, reason: 'demo-ended', ...detail };
  const ok = state.credits >= cost;
  return { ok, reason: ok ? null : 'money', ...detail };
}

export function buyProducer(state, id, count = 1, b = SEA) {
  const offer = producerOffer(state, id, count, b);
  if (!offer.ok) return offer;
  const beforeMilestone = milestoneMult(state.owned[id], b);
  state.credits -= offer.cost;
  state.owned[id] += offer.count;
  const milestone = milestoneMult(state.owned[id], b) > beforeMilestone;
  return { ...offer, milestone };
}

// ── 선체 강화와 수심 ─────────────────────────────────────

export function depthOf(state, b = SEA) {
  return b.hull[Math.min(state.hull, b.hull.length - 1)].depth;
}

export function zoneOf(state, b = SEA) {
  const d = depthOf(state, b);
  let zone = b.zones[0].id;
  for (const z of b.zones) if (d >= z.from) zone = z.id;
  return zone;
}

export function hullOffer(state, b = SEA) {
  const next = b.hull[state.hull + 1];
  if (!next) return { ok: false, reason: 'max' };
  const detail = { level: state.hull + 1, depth: next.depth, cost: Math.ceil(next.cost * costMult(state, b)), requires: next.requires ?? null };
  if (next.requires && !state.blueprints.includes(next.requires)) return { ok: false, reason: 'blueprint', ...detail };
  if (next.signal && (state.signal?.fragments ?? 0) < next.signal) return { ok: false, reason: 'signal', need: next.signal, have: state.signal?.fragments ?? 0, ...detail };
  if (state.demoEnded) return { ok: false, reason: 'demo-ended', ...detail };
  const ok = state.credits >= detail.cost;
  return { ok, reason: ok ? null : 'money', ...detail };
}

export function buyHull(state, b = SEA) {
  const offer = hullOffer(state, b);
  if (!offer.ok) return offer;
  const zoneBefore = zoneOf(state, b);
  state.credits -= offer.cost;
  state.hull += 1;
  const zone = zoneOf(state, b);
  const unlocked = Object.keys(b.producers).filter((id) => b.producers[id].unlockHull === state.hull && isProducerUnlocked(state, id, b));
  // 데모판은 심해층에 닿으면 끝난다. 저장 코드를 정식판에 넣으면 이어진다
  const outpostOpened = Boolean(b.outpost && state.outpost && !state.outpost.open && state.hull >= b.outpost.unlockHull);
  if (outpostOpened) state.outpost.open = true;
  const signalOpened = Boolean(b.signal && state.signal && state.hull === b.signal.unlockHull && state.signal.nextMs === null && state.signal.fragments < b.signal.need);
  const demoEnd = state.demo && state.hull >= b.demoEndHull;
  if (demoEnd) {
    state.demoEnded = true;
    state.creature = null;
  }
  // 정식판 엔딩: 신호 조각이 있어야 살 수 있는 마지막 선체(해구 바닥)를 산 순간 한 번만 남긴다.
  // 데모 표의 마지막 선체는 신호 조건이 없어서 엔딩이 되지 않는다.
  const ending = Boolean(!state.demo && b.signal && state.hull === b.hull.length - 1 && !state.ending);
  if (ending) state.ending = { atMs: state.timeMs };
  return { ...offer, newZone: zone !== zoneBefore ? zone : null, unlocked, demoEnd, outpostOpened, signalOpened, ending };
}

// 엔딩 요약 (화면과 테스트가 같은 숫자를 본다). 아직 엔딩 전이면 null
export function endingView(state, b = SEA) {
  if (!state.ending) return null;
  return {
    atMs: state.ending.atMs,
    seen: Boolean(state.ending.seen),
    depth: depthOf(state, b),
    codex: state.codex.length,
    codexTotal: Object.keys(b.creatures).length,
    returns: state.returns,
  };
}

// 계속 보기: 엔딩 화면을 닫고 그대로 이어서 논다. 새로 고쳐도 다시 뜨지 않게 본 것으로 남긴다
export function dismissEnding(state) {
  if (!state.ending) return { ok: false, reason: 'none' };
  state.ending.seen = true;
  return { ok: true };
}

// ── 연구 ─────────────────────────────────────────────

// 연구를 사면 초당 수입이 얼마나 느는지 (자동 운항 포함)
function gainOf(state, apply, b) {
  const before = incomePerSec(state, b);
  apply();
  const after = incomePerSec(state, b);
  return after - before;
}

export function researchOffer(state, id, b = SEA) {
  const r = b.research[id];
  if (!r) return { ok: false, reason: 'unknown' };
  if (hasResearch(state, id)) return { ok: false, reason: 'owned' };
  if (state.hull < r.unlockHull) return { ok: false, reason: 'locked', unlockHull: r.unlockHull };
  const gain = gainOf(state, () => state.research.push(id), b);
  state.research.pop();
  const cost = Math.ceil(r.cost * costMult(state, b));
  const detail = { id, cost, gain, payback: gain > 0 ? cost / gain : Infinity };
  if (state.demoEnded) return { ok: false, reason: 'demo-ended', ...detail };
  const ok = state.credits >= cost;
  return { ok, reason: ok ? null : 'money', ...detail };
}

export function buyResearch(state, id, b = SEA) {
  const offer = researchOffer(state, id, b);
  if (!offer.ok) return offer;
  state.credits -= offer.cost;
  state.research.push(id);
  return offer;
}

// ── 갈래 선택 (공짜, 구역마다 하나) ───────────────────────

export function branchOffer(state, zone, b = SEA) {
  const br = b.branches[zone];
  if (!br) return { ok: false, reason: 'unknown' };
  if (state.branches[zone]) return { ok: false, reason: 'chosen', pick: state.branches[zone] };
  if (state.hull < br.unlockHull) return { ok: false, reason: 'locked', unlockHull: br.unlockHull };
  if (state.demoEnded) return { ok: false, reason: 'demo-ended' };
  const gains = {};
  for (const pick of Object.keys(br.options)) {
    state.branches[zone] = pick;
    gains[pick] = incomePerSec(state, b);
    delete state.branches[zone];
    gains[pick] -= incomePerSec(state, b);
  }
  return { ok: true, options: Object.keys(br.options), gains };
}

export function chooseBranch(state, zone, pick, b = SEA) {
  const offer = branchOffer(state, zone, b);
  if (!offer.ok) return offer;
  if (!offer.options.includes(pick)) return { ok: false, reason: 'unknown' };
  state.branches[zone] = pick;
  return { ok: true, zone, pick };
}

// ── 자리를 비운 동안 ──────────────────────────────────

// 실제로 흐른 시간(ms)을 받아, 돌려줄 크레딧과 반영한 시간을 계산한다
export function offlineEarnings(state, elapsedMs, b = SEA) {
  const o = b.offline;
  if (!Number.isFinite(elapsedMs) || elapsedMs < o.minMs || state.demoEnded) return { credits: 0, ms: 0 };
  const ms = Math.min(elapsedMs, o.capMs);
  const perSec = baseIncome(state, b) + autoTapsPerSec(state, b) * tapValue(state, b);
  const extra = state.blueprints.reduce((n, id) => n + (b.blueprints?.[id]?.effect.offlineEfficiency ?? 0), 0);
  return { credits: perSec * (o.efficiency + extra) * (ms / 1000), ms };
}

export function applyOffline(state, elapsedMs, b = SEA) {
  const r = offlineEarnings(state, elapsedMs, b);
  if (r.credits > 0) earn(state, r.credits);
  return r;
}

// 다음 목표까지 남은 시간(초). 돈이 이미 있으면 0
// extraPerSec: 화면의 초당 수입에 안 잡히는 것(손으로 누르는 몫)을 더해 잴 때 쓴다
export function secondsUntil(state, cost, b = SEA, extraPerSec = 0) {
  if (state.credits >= cost) return 0;
  const rate = incomePerSec(state, b) + Math.max(0, extraPerSec);
  return rate > 0 ? (cost - state.credits) / rate : Infinity;
}

// ── 귀환과 기지 설계도 ─────────────────────────────────

// 이번 잠수에서 번 크레딧으로 받는 탐사 기록. 정식판 표에 상한(capByHull)이 있으면 선체 단계에 맞춰 자른다 (#109)
export function recordsFor(runEarned, b = SEA, hull = null) {
  const raw = Math.floor(Math.sqrt(Math.max(0, runEarned) / b.records.divisor));
  const caps = b.records.capByHull;
  if (!caps || hull === null) return raw;
  return Math.min(raw, caps[Math.min(Math.max(hull, 0), caps.length - 1)]);
}

// 이번 잠수를 전진 기지에서 시작했으면 탐사 기록이 준다 (정식판)
function runRecordsMult(state, b) {
  return b.outpost && state.outpost?.run === 'outpost' ? b.outpost.recordsMult : 1;
}

export function returnOffer(state, b = SEA) {
  const gain = Math.floor(recordsFor(state.runEarned, b, state.hull) * runRecordsMult(state, b));
  const openDepth = b.hull[b.records.openHull].depth;
  if (state.demoEnded) return { ok: false, reason: 'demo-ended', gain, openDepth };
  if (state.hull < b.records.openHull) return { ok: false, reason: 'depth', gain, openDepth };
  return { ok: gain > 0, reason: gain > 0 ? null : 'nothing', gain, openDepth };
}

// 설계도의 시작 효과를 지금 판에 붙인다 (새 잠수를 시작할 때, 그리고 산 순간)
function applyStart(state, id, b) {
  const e = b.blueprints[id]?.effect ?? {};
  for (const [pid, n] of Object.entries(e.startOwned ?? {})) state.owned[pid] = Math.max(state.owned[pid], n);
  if (e.startResearch && !state.research.includes(e.startResearch)) state.research.push(e.startResearch);
}

// 귀환: 이번 잠수의 진행은 처음으로, 탐사 기록·도감·설계도는 남는다
export function doReturn(state, b = SEA) {
  const offer = returnOffer(state, b);
  if (!offer.ok) return offer;
  state.records += offer.gain;
  state.returns += 1;
  state.credits = 0;
  state.runEarned = 0;
  for (const id of Object.keys(state.owned)) state.owned[id] = 0;
  state.hull = 0;
  state.research = [];
  state.branches = {};
  state.boostMs = 0;
  state.creature = null;
  state.creaturesSeen = 0;
  if (b.discovery) state.nextCreatureMs = state.timeMs + b.discovery.firstMs;
  for (const id of state.blueprints) applyStart(state, id, b);
  const from = startDive(state, b);
  return { ok: true, gain: offer.gain, records: state.records, from };
}

export function blueprintOffer(state, id, b = SEA) {
  const bp = b.blueprints[id];
  if (!bp) return { ok: false, reason: 'unknown' };
  if (state.blueprints.includes(id)) return { ok: false, reason: 'owned', cost: bp.cost };
  if (state.demoEnded) return { ok: false, reason: 'demo-ended', cost: bp.cost };
  const ok = state.records >= bp.cost;
  return { ok, reason: ok ? null : 'records', cost: bp.cost };
}

export function buyBlueprint(state, id, b = SEA) {
  const offer = blueprintOffer(state, id, b);
  if (!offer.ok) return offer;
  state.records -= offer.cost;
  state.blueprints.push(id);
  applyStart(state, id, b);
  return { ok: true, id };
}

// ── 신호 추적 (정식판, docs/full-edition.md 3-3) ─────────────────
// 고리가 시작한 때는 signal.nextMs 하나로 적는다. 고리가 다 퍼지면(놓치면) 다음 고리를 잡는다.

export function signalOpen(state, b = SEA) {
  return Boolean(b.signal && state.signal) && state.hull >= b.signal.unlockHull;
}

function pulseLen(state, b) {
  return b.signal.pulseMs * (state.signal.slow ? b.signal.slowMult : 1);
}

function scheduleSignal(state, b, first = false) {
  const g = b.signal;
  if (state.signal.fragments >= g.need) {
    state.signal.nextMs = null;
    return;
  }
  state.signal.nextMs = state.timeMs + (first ? g.firstMs : g.gapMinMs + nextRandom(state) * (g.gapMaxMs - g.gapMinMs));
}

// 고리가 지금 얼마나 퍼졌는지 0~1. 고리가 없으면 null
export function signalPhase(state, b = SEA) {
  if (!signalOpen(state, b) || state.signal.nextMs === null) return null;
  const p = (state.timeMs - state.signal.nextMs) / pulseLen(state, b);
  return p >= 0 && p <= 1 ? p : null;
}

export function signalInWindow(state, b = SEA) {
  const p = signalPhase(state, b);
  return p !== null && Math.abs(p - b.signal.target) <= b.signal.window + 1e-9;
}

// 맞출 수 있는 시간(밀리초). 천천히 맞추기면 slowMult배
export function signalWindowMs(state, b = SEA) {
  return b.signal ? 2 * b.signal.window * pulseLen(state, b) : 0;
}

export function setSignalSlow(state, slow) {
  if (state.signal) state.signal.slow = Boolean(slow);
}

function gainFragment(state, b) {
  state.signal.fragments = Math.min(b.signal.need, state.signal.fragments + 1);
}

function tickSignal(state, events, b) {
  if (!signalOpen(state, b)) return;
  const g = state.signal;
  if (g.nextMs === null) {
    if (g.fragments < b.signal.need) scheduleSignal(state, b, true);
    return;
  }
  if (state.timeMs <= g.nextMs + pulseLen(state, b)) return;
  // 고리를 놓쳤다: 자동 삼각측량이 찬다
  g.auto = Math.min(1, g.auto + b.signal.autoStep);
  if (g.auto >= 1 - 1e-9) {
    g.auto = 0;
    gainFragment(state, b);
    events.push({ type: 'signal', auto: true, fragments: g.fragments });
  } else {
    events.push({ type: 'signal-miss', auto: g.auto });
  }
  scheduleSignal(state, b);
}

// 고리를 누른다. 표적 안이면 조각 하나
export function hitSignal(state, b = SEA) {
  const phase = signalPhase(state, b);
  if (phase === null) return { ok: false, reason: 'none' };
  if (!signalInWindow(state, b)) return { ok: false, reason: phase < b.signal.target ? 'early' : 'late' };
  gainFragment(state, b);
  scheduleSignal(state, b);
  return { ok: true, fragments: state.signal.fragments, need: b.signal.need };
}

export function signalView(state, b = SEA) {
  if (!signalOpen(state, b)) return null;
  const g = state.signal;
  return { fragments: g.fragments, need: b.signal.need, auto: g.auto, phase: signalPhase(state, b), inWindow: signalInWindow(state, b),
    target: b.signal.target, window: b.signal.window, slow: Boolean(g.slow), done: g.fragments >= b.signal.need };
}

// ── 전진 기지 (정식판, docs/full-edition.md 3-2) ─────────────────

export function outpostOpen(state, b = SEA) {
  return Boolean(b.outpost && state.outpost?.open);
}

// 다음 귀환 뒤 어디서 시작할지 고른다: 'surface' 또는 'outpost'
export function setStartAt(state, where, b = SEA) {
  if (!['surface', 'outpost'].includes(where)) return { ok: false, reason: 'unknown' };
  if (where === 'outpost' && !outpostOpen(state, b)) return { ok: false, reason: 'locked' };
  state.outpost.startAt = where;
  return { ok: true, startAt: where };
}

// 귀환 직후: 전진 기지를 골랐으면 1,000m 기지에서 다시 시작한다
function startDive(state, b) {
  if (!state.outpost) return 'surface';
  const fromOutpost = outpostOpen(state, b) && state.outpost.startAt === 'outpost';
  state.outpost.run = fromOutpost ? 'outpost' : 'surface';
  if (!fromOutpost) return 'surface';
  state.hull = Math.max(state.hull, b.outpost.startHull);
  for (const [id, n] of Object.entries(b.outpost.startOwned)) state.owned[id] = Math.max(state.owned[id] ?? 0, n);
  return 'outpost';
}

// 돌아가면 받을 기록을 두 시작 자리로 나란히 보여 준다 (지금 잠수 기준)
export function outpostView(state, b = SEA) {
  if (!outpostOpen(state, b)) return null;
  return { startAt: state.outpost.startAt, run: state.outpost.run ?? 'surface', recordsMult: b.outpost.recordsMult, startDepth: b.hull[b.outpost.startHull].depth };
}

// ── 승무원 배치 (정식판, docs/full-edition.md 3-1) ─────────────────
// 숫자는 정식판 표(b.crew)에만 있다. 데모 표에는 없어서 데모에서는 아무 효과도 없다.

export function crewOpen(state, b = SEA) {
  return Boolean(b.crew) && state.hull >= b.crew.unlockHull;
}

// 지금 자리에 앉아 일하고 있는(이동이 끝난) 승무원의 효과
function crewEffects(state, b) {
  if (!crewOpen(state, b) || !state.crew) return [];
  const list = [];
  for (const [id, c] of Object.entries(state.crew)) {
    if (!c?.post || c.readyMs > state.timeMs) continue;
    const p = b.crew.posts[c.post];
    if (!p) continue;
    const k = b.crew.specialty[id] === c.post ? b.crew.specialtyMult : 1;
    const f = (v) => 1 + (v - 1) * k;
    if (p.costMult) list.push({ costMult: f(p.costMult) });
    if (p.gapMult) list.push({ discoveryMult: 1 / f(p.gapMult), boostTimeMult: f(p.boostTimeMult ?? 1) });
    if (p.mult && c.target) list.push({ producer: c.target, mult: f(p.mult) });
    if (p.tapMult) list.push({ tapMult: f(p.tapMult) });
  }
  return list;
}

// 연구·선체 강화 비용에 곱하는 배수
export function costMult(state, b = SEA) {
  return effects(state, b).reduce((m, e) => m * (e.costMult ?? 1), 1);
}

// 승무원 한 명의 자리를 바꾼다. 다른 사람이 앉은 자리면 둘이 자리를 맞바꾼다.
// post: 자리 이름 또는 null(쉬기). target: 정비고에서 손볼 장비
export function assignCrew(state, id, post, target = null, b = SEA) {
  if (!crewOpen(state, b)) return { ok: false, reason: 'locked', unlockHull: b.crew?.unlockHull ?? null };
  if (state.demoEnded) return { ok: false, reason: 'demo-ended' };
  const me = state.crew?.[id];
  if (!me || (post !== null && !b.crew.posts[post])) return { ok: false, reason: 'unknown' };
  const needsTarget = Boolean(post && b.crew.posts[post].mult);
  if (needsTarget && !b.producers[target]) return { ok: false, reason: 'target' };
  const want = needsTarget ? target : null;
  if (me.post === post && (me.target ?? null) === want) return { ok: true, id, post, readyMs: me.readyMs, swapped: null };
  const readyMs = state.timeMs + b.crew.moveMs;
  const otherId = post ? Object.keys(state.crew).find((o) => o !== id && state.crew[o].post === post) : undefined;
  if (otherId) {
    const other = state.crew[otherId];
    other.post = me.post;
    other.target = me.post && b.crew.posts[me.post]?.mult ? (me.target ?? null) : null;
    other.readyMs = other.post ? readyMs : 0;
  }
  me.post = post;
  me.target = want;
  me.readyMs = post ? readyMs : 0;
  return { ok: true, id, post, readyMs: me.readyMs, swapped: otherId ?? null };
}

// 화면용: 승무원마다 앉은 자리, 남은 이동 시간(초), 특기 자리인지
export function crewView(state, b = SEA) {
  if (!b.crew || !state.crew) return [];
  return Object.entries(state.crew).map(([id, c]) => ({
    id, post: c.post, target: c.target ?? null,
    movingSec: Math.max(0, (c.readyMs - state.timeMs) / 1000),
    specialty: b.crew.specialty[id], onSpecialty: b.crew.specialty[id] === c.post,
  }));
}
