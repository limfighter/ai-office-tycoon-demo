// 브라우저 화면. 규칙은 sea.js에 있고 여기서는 보여 주고 누른 것만 전한다.
import { SEA } from './balance.js';
import {
  BLUEPRINT_IDS, BRANCH_ZONES, CREATURE_IDS, PRODUCER_IDS, RESEARCH_IDS, applyOffline, autoTapsPerSec, autopilotShare, boostMult, branchOffer, buyHull, buyProducer,
  blueprintOffer, buyBlueprint, buyResearch, catchCreature, doReturn, returnOffer, chooseBranch, completeZones, createSea, depthOf, hullOffer, incomePerSec, isProducerUnlocked, nextMilestone, producerOffer, producerRate,
  researchOffer, secondsUntil, tap, tapValue, tickSea, zoneOf, assignCrew, crewOpen, crewView, CREW_POSTS, outpostView, setStartAt, hitSignal, setSignalSlow, signalView, endingView, dismissEnding,
} from './sea.js';
import { clearStorage, exportSave, importSave, loadFromStorage, replaceState, saveToStorage } from './save.js';
import { DEFAULT_LANG, LANG_KEY, STRINGS, fill } from './strings.js';
import { formatDuration, formatNumber } from './num.js';
import { BASE, CLAW, TERRAIN, creatureStyle, creatureSvg, iconSvg } from './art.js';
import { spriteSvg } from './sprites.js';
import { frameStep } from './clock.js';
import { seaColors, zoneProgress } from './seacolor.js';
import { VIEW_OPTIONS, applyView, readView, saveView } from './view.js';
import { createSound } from './sound.js';

const defaultStorage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

// 누가 말하는지: 탐사는 성큼, 연구는 궁리, 장비는 뚝딱
const SPEAKER = { signalOpen: 'stride', signalAuto: 'ponder', signal1: 'stride', signal2: 'ponder', signal3: 'tinker', signal4: 'ponder', signal5: 'stride', outpostOpen: 'tinker', outpostStart: 'stride', crew: 'ponder', crewRest: 'ponder', ret: 'stride', blueprint: 'tinker', creature: 'stride', creatureAgain: 'stride', codexZone: 'ponder', hull: 'stride', zone: 'stride', research: 'ponder', branch: 'ponder', unlock: 'tinker', milestone: 'tinker', offline: 'tinker', start: 'tinker' };
const LOG_LINES = 4;
const TALK_QUEUE = 3;
// 창 밑 자막 띠에 띄우는 큰 사건. 나머지 대사는 화면 낭독기용 목록에만 남는다.
// 처음 3분에는 새 장비·연구·갈래도 알려 줘서 화면이 조용해지지 않게 한다
const SHOWN = new Set(['signalOpen', 'signal1', 'signal2', 'signal3', 'signal4', 'signal5', 'outpostOpen', 'outpostStart', 'start', 'offline', 'hull', 'creature', 'codexZone', 'ret', 'unlock', 'research', 'branch']);
// 1,000m로 내려가려면 있어야 하는 설계도(내압 선체). 귀환 뒤 길 안내는 이걸 사기 전까지만 보인다
const NEEDED_BLUEPRINT = 'pressureHull';

const MAX_DEPTH = SEA.hull[SEA.hull.length - 1].depth;

export function mount(root, {
  seed = Date.now(), demo = false, lang = DEFAULT_LANG, now = () => performance.now(), wallClock = () => Date.now(),
  storage = defaultStorage(), autosaveMs = 5000, track = () => {}, sound = null,
} = {}) {
  const t = STRINGS[lang] ?? STRINGS[DEFAULT_LANG];
  const num = (n) => formatNumber(n, t.numberUnits);
  const dur = (sec) => formatDuration(sec, t.timeUnits);
  const view = readView(storage);
  // 효과음: 손으로 한 일에만 낸다(자동 운항은 조용히). 끄기는 보기 설정에 남는다
  const sfx = sound ?? createSound({ muted: view.muted, minGapMs: 80 });
  sfx.setMuted(view.muted);
  if (globalThis.document) {
    document.documentElement.lang = lang;
    document.title = t.title;
    applyView(document.documentElement, view);
  }
  // 이 브라우저에 저장된 게임이 있으면 이어서 하고, 자리를 비운 동안 모은 것을 더한다
  const state = loadFromStorage(storage, { demo }) ?? createSea({ seed, demo });
  const continuing = Boolean(state.savedAt);
  const away = state.savedAt ? applyOffline(state, wallClock() - state.savedAt) : { credits: 0 };
  let amount = 1;

  root.innerHTML = `
    <header class="top">
      <h1>${t.title}</h1>
      <button type="button" class="lang" data-lang-switch aria-label="${t.switchLangLabel}">${t.switchLang}</button>
    </header>
    <section class="hud">
      <div class="hud-credits"><span class="label">${t.credits}</span><strong data-credits></strong><span class="rate" data-rate></span><span class="boost" data-boost></span></div>
      <div class="hud-depth"><span class="label">${t.depth}</span><strong data-depth></strong><span class="zone" data-zone></span></div>
    </section>
    <section class="sea" data-sea aria-label="${t.seaLabel}">
      <div class="scene" data-scene aria-hidden="true">
        <span class="ray"></span><span class="ray r2"></span><span class="lamp"></span><span class="lamp l2"></span>
        <div class="layer">${'<span class="snow"></span>'.repeat(12)}</div><div class="layer">${'<span class="speck"></span>'.repeat(10)}</div>
        ${TERRAIN}
        <div class="layer">${'<span class="bubble"></span>'.repeat(6)}</div>
        <div class="base" data-base>${BASE}</div>
        <div class="fleet" data-fleet></div>
        <span class="vignette"></span>
        <b class="depth-tag" data-gauge></b>
      </div>
      <p class="banner" data-banner aria-hidden="true"></p>
      <button type="button" class="collect" data-tap aria-label="${t.tapLabel}">
        ${CLAW}<span>${t.tap}</span><strong data-tap-value></strong>
      </button>
      <p class="auto-note" data-auto-note></p>
      <button type="button" class="signal" data-signal hidden style="--t:${SEA.signal?.target ?? 0.7}" aria-label="${t.signalUi?.label ?? ''}"><span class="sig-target"></span><span class="sig-ring" data-sig-ring></span></button>
      <p class="signal-note" data-signal-note hidden></p>
      <p class="sr-only" data-signal-live aria-live="assertive"></p>
      <div class="found" data-found aria-hidden="true"></div>
      <ul class="sr-only" data-log aria-live="polite" aria-label="${t.log.title}"></ul>
      <div class="fx" data-fx aria-hidden="true"></div>
    </section>
    <div class="talk" data-talk aria-hidden="true"></div>
    <section class="goal" data-goal></section>
    <div class="columns">
      <section class="gear" data-gear-box>
        <h2>${t.gear.title}</h2>
        <p class="hint">${t.gear.hint}</p>
        <div class="amount" role="group" aria-label="${t.gear.amount}">
          ${[1, 10, 'max'].map((a) => `<button type="button" data-amount="${a}" aria-pressed="${a === amount}">${a === 'max' ? t.gear.max : `×${a}`}</button>`).join('')}
        </div>
        <div class="gear-list" data-gear></div>
        <section class="codex" data-codex-box>
          <h2>${t.codex.title}</h2>
          <p class="hint">${t.codex.hint}</p>
          <div data-codex></div>
        </section>
      </section>
      <section class="lab" data-lab-box>
        <h2>${t.lab.title}</h2>
        <p class="hint">${t.lab.hint}</p>
        <div data-branch></div>
        <div class="crew-box" data-crew hidden></div>
        <div class="lab-list" data-lab></div>
        <div class="bp" data-bp></div>
        <details class="save" data-save>
          <summary>${t.save.title}</summary>
          <p class="hint">${t.save.hint}</p>
          <textarea data-code rows="3" spellcheck="false" autocomplete="off" aria-label="${t.save.title}" placeholder="${t.save.placeholder}"></textarea>
          <div class="save-actions">
            <button type="button" data-save-make>${t.save.make}</button>
            <button type="button" data-save-load>${t.save.load}</button>
          </div>
          <p class="save-msg" data-save-msg role="status" aria-live="polite"></p>
        </details>
        <details class="settings" data-settings>
          <summary>${t.view.title}</summary>
          ${VIEW_OPTIONS.map((k) => `<label><input type="checkbox" data-view="${k}" ${view[k] ? 'checked' : ''}>${t.view[k]}</label>`).join('')}
          <label><input type="checkbox" data-mute ${view.muted ? 'checked' : ''}>${t.view.mute}</label>
          ${SEA.signal ? `<label><input type="checkbox" data-slow-signal ${view.slowSignal ? 'checked' : ''}>${t.view.slowSignal}</label>` : ''}
        </details>
      </section>
    </div>
    <nav class="dock" aria-label="${t.dockLabel}">
      <span class="dock-money" aria-hidden="true" data-dock-money></span>
      <button type="button" data-jump="gear">${t.dockGear} <span class="ready" data-dock-gear></span></button>
      <button type="button" data-jump="lab">${t.dockLab} <span class="ready" data-dock-lab></span></button>
    </nav>
    <div class="overlay" data-overlay hidden></div>`;

  const $ = (sel) => root.querySelector(sel);
  const el = {
    credits: $('[data-credits]'), rate: $('[data-rate]'), depth: $('[data-depth]'), zone: $('[data-zone]'),
    sea: $('[data-sea]'), tapValue: $('[data-tap-value]'), autoNote: $('[data-auto-note]'), fx: $('[data-fx]'),
    goal: $('[data-goal]'), log: $('[data-log]'), gear: $('[data-gear]'), branch: $('[data-branch]'), lab: $('[data-lab]'), crew: $('[data-crew]'), signal: $('[data-signal]'), sigRing: $('[data-sig-ring]'), sigNote: $('[data-signal-note]'), sigLive: $('[data-signal-live]'),
    gearBox: $('[data-gear-box]'), labBox: $('[data-lab-box]'), dockMoney: $('[data-dock-money]'),
    dockGear: $('[data-dock-gear]'), dockLab: $('[data-dock-lab]'), overlay: $('[data-overlay]'),
    code: $('[data-code]'), saveMsg: $('[data-save-msg]'), boost: $('[data-boost]'), fleet: $('[data-fleet]'), base: $('[data-base]'),
    banner: $('[data-banner]'), codex: $('[data-codex]'), bp: $('[data-bp]'), gauge: $('[data-gauge]'), talk: $('[data-talk]'), found: $('[data-found]'),
  };

  // ── 승무원 대사 ──
  // 큰 사건(수심 돌파, 첫 발견, 도감 완성, 귀환)만 관측창 밑 한 줄 자막으로 잠깐 띄운다.
  // 겹치면 차례로 보여 주고, 화면 낭독기는 숨은 목록으로 모든 대사를 읽는다.
  const log = [];
  const talkQueue = [];
  let talkTimer = null;
  function say(kind, values = {}) {
    const line = { kind, who: SPEAKER[kind], text: fill(t.log[kind], values) };
    log.unshift(line);
    log.length = Math.min(log.length, LOG_LINES);
    renderLog();
    if (!SHOWN.has(kind)) return;
    talkQueue.push(line);
    if (talkQueue.length > TALK_QUEUE) talkQueue.splice(0, talkQueue.length - TALK_QUEUE);
    if (!talkTimer) nextTalk();
  }
  function nextTalk() {
    const line = talkQueue.shift();
    if (!line) {
      talkTimer = null;
      el.talk.classList.remove('show');
      return;
    }
    const who = line.who;
    el.talk.className = `talk crew-${who}`;
    el.talk.innerHTML = `<span class="face">${spriteSvg(who)}</span><p><b>${t.crew[who].name}</b> <span>${line.text}</span></p>`;
    void el.talk.offsetWidth;
    el.talk.classList.add('show');
    // 긴 대사는 조금 더 오래, 뒤에 기다리는 대사가 있으면 조금 빨리
    const ms = Math.min(5200, 2200 + line.text.length * 45) - (talkQueue.length ? 600 : 0);
    talkTimer = setTimeout(nextTalk, ms);
  }
  function renderLog() {
    el.log.innerHTML = log.map((l, i) => `<li class="crew-${l.who}${i === 0 ? ' fresh' : ''}">${t.crew[l.who].name}: ${l.text}</li>`).join('');
  }

  // ── 위쪽 숫자 ──
  let seaDepth = -1;
  // 손으로 누르는 몫은 화면의 초당 수입에 안 들어간다. 최근 몇 초 실제로 누른 속도로 다음 목표까지 남은 시간을 잰다
  const TAP_WINDOW_MS = 5000;
  const tapTimes = [];
  function noteTap() {
    const t = now();
    tapTimes.push(t);
    while (tapTimes.length > 0 && t - tapTimes[0] > TAP_WINDOW_MS) tapTimes.shift();
  }
  function manualPerSec() {
    const t = now();
    const recent = tapTimes.filter((x) => t - x <= TAP_WINDOW_MS);
    if (recent.length === 0) return 0;
    const span = Math.max(1000, Math.min(TAP_WINDOW_MS, t - recent[0]));
    return (recent.length / (span / 1000)) * tapValue(state) * boostMult(state);
  }
  function renderHud() {
    const rate = incomePerSec(state);
    el.credits.textContent = num(state.credits);
    el.dockMoney.textContent = el.credits.textContent;
    el.rate.textContent = `+${num(rate)}${t.perSec}`;
    el.depth.textContent = `${depthOf(state).toLocaleString(t.locale)}${t.meters}`;
    el.gauge.textContent = el.depth.textContent;
    const zone = zoneOf(state);
    el.zone.textContent = t.zones[zone];
    el.sea.dataset.zone = zone;
    const d = depthOf(state);
    if (d !== seaDepth) {
      seaDepth = d;
      const c = seaColors(d);
      for (const [k, v] of Object.entries({ '--depth': String(Math.min(1, d / 1000)), '--sea-top': c.top, '--sea-bot': c.bot,
        '--far': c.far, '--mid': c.mid, '--near': c.near, '--pz': zoneProgress(d, SEA.zones, MAX_DEPTH).toFixed(3) })) el.sea.style.setProperty(k, v);
    }
    el.tapValue.textContent = `+${num(tapValue(state))}`;
    el.autoNote.textContent = autoTapsPerSec(state) > 0 ? fill(t.autoTapping, { p: Math.round(autopilotShare(state) * 100) }) : '';
    el.boost.textContent = state.boostMs > 0 ? fill(t.boost, { m: SEA.discovery.boostMult, t: dur(Math.ceil(state.boostMs / 1000)) }) : '';
    el.sea.classList.toggle('boosted', state.boostMs > 0);
  }

  // ── 바다 장면: 산 장비가 떠다닌다(종류마다 셋까지, 나머지는 ×N) ──
  let fleetKey = '';
  function renderFleet() {
    const key = JSON.stringify(state.owned);
    if (key === fleetKey) return;
    fleetKey = key;
    const parts = [];
    PRODUCER_IDS.forEach((id, p) => {
      const n = state.owned[id];
      for (let k = 0; k < Math.min(3, n); k++) {
        const left = 4 + ((p * 37 + k * 29) % 86);
        const top = 46 + ((p * 17 + k * 23) % 32);
        const tag = k === 0 && n > 3 ? `<span class="count">×${num(n)}</span>` : '';
        parts.push(`<span class="float" style="left:${left}%;top:${top}%;--bob:${(p + k) % 3}">${iconSvg(id)}${tag}</span>`);
      }
    });
    el.fleet.innerHTML = parts.join('');
  }

  // 장비를 사면 기지 밑 해치에서 그 장비가 나가 바다로 사라진다
  function launch(id) {
    const n = document.createElement('span');
    n.className = 'launch';
    n.innerHTML = iconSvg(id);
    el.base.append(n);
    setTimeout(() => n.remove(), 1700);
  }

  // ── 생물 발견: 지나가는 동안만 누를 수 있다 ──
  let creatureNode = null;
  function renderCreature() {
    const c = state.creature;
    if (c && creatureNode?.dataset.creature !== c.id) {
      creatureNode?.remove();
      creatureNode = document.createElement('button');
      creatureNode.type = 'button';
      creatureNode.className = 'creature';
      creatureNode.dataset.creature = c.id;
      creatureNode.setAttribute('aria-label', t.creatureLabel);
      creatureNode.innerHTML = creatureSvg(c.id);
      creatureNode.setAttribute('style', creatureStyle(c.id));
      // 남은 시간에 맞춰 헤엄치는 위치를 맞춘다 (다시 열었을 때도 이어지게)
      const total = SEA.discovery.visibleMs;
      creatureNode.style.setProperty('--swim', `${total}ms`);
      creatureNode.style.setProperty('--swim-delay', `${-(total - Math.max(0, c.untilMs - state.timeMs))}ms`);
      el.sea.append(creatureNode);
    } else if (!c && creatureNode) {
      creatureNode.remove();
      creatureNode = null;
    }
  }

  // 처음 잡은 생물: 이름·한 줄 설명·도감 몇 마리째인지를 2~3초 보여 준다 (누르기는 막지 않는다)
  let foundTimer = 0;
  function foundCard(id, zone) {
    const ids = CREATURE_IDS.filter((x) => SEA.creatures[x] === zone);
    const n = ids.filter((x) => state.codex.includes(x)).length;
    el.found.innerHTML = `<span class="art" style="${creatureStyle(id)}">${creatureSvg(id)}</span>
      <span class="found-text"><small>${t.found.title}</small><b>${t.creatures[id].name}</b><span>${t.creatures[id].desc}</span>
      <em>${fill(t.found.count, { zone: t.zones[zone], n, total: ids.length })}</em></span>`;
    el.found.classList.remove('show');
    void el.found.offsetWidth;
    el.found.classList.add('show');
    clearTimeout(foundTimer);
    foundTimer = setTimeout(() => el.found.classList.remove('show'), 2800);
  }

  function banner(text) {
    el.banner.textContent = text;
    flash(el.banner, 'show', 2800);
  }

  // ── 도감 ──
  let codexKey = '';
  function renderCodex() {
    const key = JSON.stringify([state.codex, lang]);
    if (key === codexKey) return;
    codexKey = key;
    const done = completeZones(state);
    const zones = [...new Set(CREATURE_IDS.map((id) => SEA.creatures[id]))];
    el.codex.innerHTML = zones.map((zone) => {
      const ids = CREATURE_IDS.filter((id) => SEA.creatures[id] === zone);
      const found = ids.filter((id) => state.codex.includes(id)).length;
      const status = done.includes(zone) ? fill(t.codex.zoneDone, { p: Math.round(SEA.discovery.codexZoneBonus * 100) })
        : fill(t.codex.found, { n: found, total: ids.length });
      const cards = ids.map((id) => (state.codex.includes(id)
        ? `<li class="codex-card"><span class="art" style="${creatureStyle(id)}">${creatureSvg(id)}</span><b>${t.creatures[id].name}</b><small>${t.creatures[id].desc}</small></li>`
        : `<li class="codex-card unknown"><span class="art">${creatureSvg(id)}</span><b>${t.codex.unknown}</b><small>${fill(t.codex.where, { zone: t.zones[zone] })}</small></li>`)).join('');
      return `<div class="codex-zone${done.includes(zone) ? ' done' : ''}" data-zone="${zone}"><h3>${t.zones[zone]} <span>${status}</span></h3><ul>${cards}</ul></div>`;
    }).join('');
  }

  // ── 다음 수심 ──
  // 버튼은 상태가 바뀔 때만 다시 만들고(누르는 도중에 바뀌지 않게), 막대와 남은 시간만 매 프레임 고친다
  let goalKey = '';
  function renderGoal() {
    const o = hullOffer(state);
    const r = returnOffer(state);
    // 귀환은 다음 수심이 설계도로 막혔을 때만 크게 권하고, 그 밖엔 작은 보조 버튼, 끝 수심에선 숨긴다
    const retOpen = r.reason !== 'depth' && r.reason !== 'demo-ended' && o.reason !== 'max';
    const retBig = retOpen && o.reason === 'blueprint';
    // 설계도가 어디 있는지: 첫 귀환 뒤 목표 칸에서 한 줄로 알려 주고 연구 칸의 설계도로 이어 준다.
    // 설계도로 막혔을 때는 귀환 카드가 그 자리를 쓰므로 겹치지 않게 비운다. 승무원 자막 띠에도 올리지 않는다
    const guide = !retBig && state.returns > 0 && !state.blueprints.includes(NEEDED_BLUEPRINT);
    const key = JSON.stringify([o.reason === 'money' ? null : o.reason, o.depth, o.cost, o.have, retOpen, retBig, guide, lang]);
    if (key !== goalKey) {
      goalKey = key;
      const ret = !retOpen ? '' : retBig ? `
      <div class="ret"><p class="ret-gain" data-ret-gain></p><p class="ret-hint">${t.ret.hint}</p>
        <button type="button" class="up ret-btn" data-return>${t.ret.button}</button></div>` : `
      <div class="ret ret-sub"><button type="button" class="ret-link" data-return>${t.ret.button}</button><small class="ret-gain" data-ret-gain></small></div>`;
      const bpGuide = !guide ? '' : `
      <button type="button" class="bp-guide" data-bp-go><span class="bp-guide-main"><b>${t.bp.go}</b><small>${t.bp.guide}</small></span></button>`;
      el.goal.innerHTML = o.reason === 'max' ? `<p class="goal-note">${t.goal.max}</p>${ret}${bpGuide}` : `
      <div class="goal-head"><span class="label">${t.goal.title}</span><strong>${o.depth.toLocaleString(t.locale)}${t.meters}</strong><span class="zone">${t.zones[zoneAt(o.depth)]}</span></div>
      <div class="bar"><div class="fill" data-goal-fill></div></div>
      <div class="goal-foot"><small data-goal-note></small>
        <button type="button" class="up" data-hull ${o.ok ? '' : 'disabled'}>${t.goal.buy}<strong>${num(o.cost)}</strong></button></div>${ret}${bpGuide}`;
    }
    if (retOpen) {
      el.goal.querySelector('[data-ret-gain]').textContent = fill(t.ret.gain, { n: r.gain, p: Math.round(r.gain * SEA.records.bonusPerRecord * 100) });
      el.goal.querySelector('[data-return]').disabled = !r.ok;
    }
    if (o.reason === 'max') return;
    const wait = secondsUntil(state, o.cost, SEA, manualPerSec());
    el.goal.querySelector('[data-goal-fill]').style.width = `${Math.min(100, (state.credits / o.cost) * 100).toFixed(1)}%`;
    el.goal.querySelector('[data-goal-note]').textContent = o.reason === 'signal' ? fill(t.signalUi.need, { n: o.have, need: o.need })
      : o.reason === 'blueprint' ? t.goal.blueprint
      : wait === 0 ? t.goal.ready : Number.isFinite(wait) ? fill(t.goal.eta, { t: dur(wait) }) : t.goal.noIncome;
    el.goal.querySelector('[data-hull]').disabled = !o.ok;
  }

  // ── 기지 설계도: 첫 귀환 뒤에 보인다 ──
  function renderBlueprints() {
    if (state.returns === 0 && state.records === 0) {
      el.bp.innerHTML = '';
      return;
    }
    const pct = Math.round(SEA.records.bonusPerRecord * 100);
    const cards = BLUEPRINT_IDS.map((id) => {
      const o = blueprintOffer(state, id);
      const owned = o.reason === 'owned';
      return `<button type="button" class="lab-card${owned ? ' owned' : ''}" data-blueprint="${id}" ${o.ok ? '' : 'disabled'}>
        <span class="lab-head"><span class="g-name">${t.blueprints[id].name}</span><strong>${owned ? t.bp.owned : fill(t.bp.cost, { n: o.cost })}</strong></span>
        <small>${t.blueprints[id].desc}</small></button>`;
    }).join('');
    el.bp.innerHTML = `<h2>${t.bp.title}</h2><p class="hint">${fill(t.bp.hint, { p: pct })}</p>
      <p class="bp-records" data-records>${fill(t.bp.records, { n: state.records, p: state.records * pct })}</p><div class="lab-list">${cards}</div>`;
  }

  const zoneAt = (depth) => SEA.zones.reduce((z, x) => (depth >= x.from ? x.id : z), SEA.zones[0].id);

  // ── 장비 ──
  function renderGear() {
    const rows = [];
    let teaser = false;
    for (const id of PRODUCER_IDS) {
      const p = SEA.producers[id];
      if (!isProducerUnlocked(state, id)) {
        if (teaser) continue;
        teaser = true;
        const why = state.demo && !p.demo && state.hull >= p.unlockHull ? t.gear.fullOnly : fill(t.gear.locked, { d: SEA.hull[p.unlockHull]?.depth ?? '?' });
        rows.push(`<div class="gear-row locked"><span class="g-icon">${iconSvg('locked')}</span><span class="g-main"><span class="g-name">???</span><small>${why}</small></span></div>`);
        continue;
      }
      const o = producerOffer(state, id, amount);
      const n = state.owned[id];
      const next = nextMilestone(n);
      const prev = [0, ...SEA.milestones].filter((m) => m <= n).pop();
      const pct = next ? ((n - prev) / (next - prev)) * 100 : 100;
      const each = n > 0 ? producerRate(state, id) / n : o.gain / o.count;
      rows.push(`
        <button type="button" class="gear-row" data-buy="${id}" ${o.ok ? '' : 'disabled'}>
          <span class="g-icon g-${id}">${iconSvg(id)}</span>
          <span class="g-main">
            <span class="g-name">${t.producers[id]} <em>${fill(t.gear.owned, { n })}</em></span>
            <small>${fill(t.gear.each, { n: num(each) })}${n ? ` · ${fill(t.gear.total, { n: num(producerRate(state, id)) })}` : ''}</small>
            ${next ? `<span class="ms"><span style="width:${pct.toFixed(0)}%"></span></span><small>${fill(t.gear.milestone, { n: next })}</small>` : ''}
          </span>
          <span class="g-cost"><strong>${o.count > 1 ? `×${o.count} ` : ''}${num(o.cost)}</strong><small>${fill(t.gear.payback, { t: dur(o.payback) })}</small></span>
        </button>`);
    }
    el.gear.innerHTML = rows.join('');
  }

  // ── 연구와 갈래 ──
  function renderLab() {
    el.branch.innerHTML = BRANCH_ZONES.map((zone) => {
      const b = branchOffer(state, zone);
      if (!b.ok) return '';
      return `<div class="branch"><strong>${fill(t.lab.branch, { zone: t.zones[zone] })}</strong><small>${t.lab.branchHint}</small>
        <div class="branch-picks">${b.options.map((pick) => `
          <button type="button" class="up" data-branch="${zone}" data-pick="${pick}">${t.branches[pick].name}
            <small>${t.branches[pick].desc}</small><small>${fill(t.lab.gainNow, { n: num(b.gains[pick]) })}</small></button>`).join('')}
        </div></div>`;
    }).join('');
    const cards = [];
    let teaser = false;
    for (const id of [...RESEARCH_IDS].sort((a, b) => SEA.research[a].cost - SEA.research[b].cost)) {
      const o = researchOffer(state, id);
      if (o.reason === 'owned') continue;
      if (o.reason === 'locked') {
        if (teaser) continue;
        teaser = true;
        cards.push(`<div class="lab-card locked"><span class="g-name">???</span><small>${fill(t.lab.locked, { d: SEA.hull[o.unlockHull].depth })}</small></div>`);
        continue;
      }
      cards.push(`
        <button type="button" class="lab-card" data-research="${id}" ${o.ok ? '' : 'disabled'}>
          <span class="lab-head"><span class="g-name">${t.research[id].name}</span><strong>${num(o.cost)}</strong></span><small>${t.research[id].desc}</small>
          ${Number.isFinite(o.payback) ? `<small class="lab-pay">${fill(t.gear.payback, { t: dur(o.payback) })}</small>` : ''}
        </button>`);
    }
    if (state.research.length) cards.push(`<p class="lab-done">${fill(t.lab.done, { n: state.research.length })}</p>`);
    el.lab.innerHTML = cards.join('');
  }

  // ── 신호 추적 (정식판 6,000m부터): 고리가 표적 원에 닿을 때 누른다 ──
  let sigLive = '';
  function renderSignal() {
    const v = signalView(state);
    if (!v) {
      el.signal.hidden = true;
      el.sigNote.hidden = true;
      return;
    }
    el.sigNote.hidden = false;
    const note = v.done ? t.signalUi.done : fill(t.signalUi.note, { n: v.fragments, need: v.need, p: Math.round(v.auto * 100) });
    if (el.sigNote.textContent !== note) el.sigNote.textContent = note;
    const on = v.phase !== null;
    el.signal.hidden = !on;
    if (on) {
      el.sigRing.style.transform = `scale(${v.phase.toFixed(3)})`;
      el.signal.classList.toggle('hot', v.inWindow);
    }
    const live = !on ? '' : v.inWindow ? t.signalUi.now : t.signalUi.coming;
    if (live !== sigLive) {
      sigLive = live;
      el.sigLive.textContent = live;
    }
  }
  function sayFragment(n, auto) {
    if (auto) say('signalAuto');
    say(`signal${Math.min(n, 5)}`);
  }
  function pressSignal() {
    const r = hitSignal(state);
    if (r.ok) {
      sfx.play('found');
      flash(el.sea, 'caught');
      sayFragment(r.fragments, false);
      persist();
      renderSignal();
      goalKey = '';
      renderGoal();
    } else if (r.reason !== 'none') {
      el.sigLive.textContent = t.signalUi[r.reason];
      sigLive = el.sigLive.textContent;
    }
    return r;
  }

  // ── 승무원 배치 (정식판 1,000m부터) ──
  let crewKey = '';
  function renderCrew(force = false) {
    const open = crewOpen(state);
    const list = open ? crewView(state) : [];
    const key = JSON.stringify([open, list.map((c) => [c.post, c.target, c.movingSec > 0]), state.owned]);
    if (!force && key === crewKey) return;
    crewKey = key;
    el.crew.hidden = !open;
    if (!open) {
      el.crew.innerHTML = '';
      return;
    }
    const u = t.crewUi;
    const owned = PRODUCER_IDS.filter((id) => isProducerUnlocked(state, id));
    el.crew.innerHTML = `<h3>${u.title}</h3><small>${u.hint}</small>
      <ul class="crew-list">${list.map((c) => {
        const name = t.crew[c.id].name;
        const note = c.movingSec > 0 ? u.moving : c.post ? (c.onSpecialty ? u.specialtyOn : t.crewPosts[c.post].desc) : u.idle;
        return `<li class="crew-row crew-${c.id}" data-crew-row="${c.id}">
          <span class="face" aria-hidden="true">${spriteSvg(c.id)}</span>
          <label><b>${name}</b> <small>${fill(u.likes, { post: t.crewPosts[c.specialty].name })}</small>
            <select data-crew-post="${c.id}" aria-label="${fill(u.postFor, { name })}">
              <option value="" ${c.post ? '' : 'selected'}>${u.none}</option>
              ${CREW_POSTS.map((p) => `<option value="${p}" ${c.post === p ? 'selected' : ''}>${t.crewPosts[p].name}${p === c.specialty ? ' ★' : ''}</option>`).join('')}
            </select></label>
          ${c.post === 'shop' ? `<label class="crew-target"><small>${u.target}</small>
            <select data-crew-target="${c.id}" aria-label="${fill(u.targetFor, { name })}">
              ${owned.map((id) => `<option value="${id}" ${c.target === id ? 'selected' : ''}>${t.producers[id]}</option>`).join('')}
            </select></label>` : ''}
          <small class="crew-note" ${c.movingSec > 0 ? 'data-moving' : ''}>${note}</small>
        </li>`;
      }).join('')}</ul>`;
  }
  function moveCrew(id, post, target) {
    const r = assignCrew(state, id, post || null, target ?? null);
    if (r.ok) {
      sfx.play('buy');
      say(post ? 'crew' : 'crewRest', { name: t.crew[id].name, post: post ? t.crewPosts[post].name : '' });
    }
    renderCrew(true);
    return r;
  }

  // 돈이나 가진 것이 바뀌어 버튼이 달라질 때만 목록을 다시 그린다
  let listKey = '';
  function renderLists(force = false) {
    const gearOk = PRODUCER_IDS.map((id) => (isProducerUnlocked(state, id) ? producerOffer(state, id, amount) : { ok: 'x' }));
    const labOk = RESEARCH_IDS.map((id) => researchOffer(state, id).reason);
    const key = JSON.stringify([gearOk.map((o) => [o.ok, o.count]), labOk, state.owned, state.hull, state.branches, amount, num(incomePerSec(state)),
      state.records, state.blueprints, state.returns]);
    if (!force && key === listKey) return;
    listKey = key;
    renderGear();
    renderLab();
    renderBlueprints();
    renderCrew(true);
    const g = PRODUCER_IDS.filter((id) => isProducerUnlocked(state, id) && producerOffer(state, id, 1).ok).length;
    const l = RESEARCH_IDS.filter((id) => researchOffer(state, id).ok).length + BRANCH_ZONES.filter((z) => branchOffer(state, z).ok).length;
    el.dockGear.textContent = g ? fill(t.dockReady, { n: g }) : '';
    el.dockLab.textContent = l ? fill(t.dockReady, { n: l }) : '';
  }

  function refresh() {
    listKey = '';
    goalKey = '';
    renderHud();
    renderGoal();
    renderLists(true);
    renderLog();
    renderFleet();
    renderCodex();
    renderCreature();
    renderSignal();
  }

  // ── 누르기 ──
  root.addEventListener('click', (e) => {
    const target = e.target.closest('button');
    if (!target) return;
    const d = target.dataset;
    if ('signal' in d) {
      pressSignal();
      return;
    }
    if ('tap' in d) {
      const r = tap(state);
      if (r.ok) {
        sfx.play('tap');
        noteTap();
        pop(`+${num(r.value)}`);
        ripple();
      }
      renderHud();
      return;
    }
    if (d.creature) {
      const r = catchCreature(state);
      if (!r.ok) return;
      const v = { name: t.creatures[r.id].name, t: dur(SEA.discovery.boostMs / 1000), m: SEA.discovery.boostMult };
      sfx.play(r.isNew ? 'found' : 'tap');
      say(r.isNew ? 'creature' : 'creatureAgain', v);
      if (r.isNew) foundCard(r.id, r.zone);
      if (r.zoneDone) {
        say('codexZone', { zone: t.zones[r.zone], p: Math.round(SEA.discovery.codexZoneBonus * 100) });
        banner(fill(t.log.codexZone, { zone: t.zones[r.zone], p: Math.round(SEA.discovery.codexZoneBonus * 100) }));
      }
      pop(t.creatures[r.id].name);
      renderCreature();
      refresh();
      flash(el.sea, 'caught');
      return;
    }
    if ('return' in d) {
      if (!returnOffer(state).ok) return;
      openReturn();
      return;
    }
    if ('returnCancel' in d) {
      closeOverlay();
      return;
    }
    if ('returnConfirm' in d) {
      closeOverlay();
      const r = doReturn(state);
      if (!r.ok) return;
      track('first-return');
      sfx.play('return');
      creatureNode?.remove();
      creatureNode = null;
      say('ret', { n: r.gain });
      if (r.from === 'outpost') say('outpostStart', { d: outpostView(state).startDepth.toLocaleString(t.locale) });
      persist();
      refresh();
      flash(el.sea, 'surface', 1600);
      banner(fill(t.ret.banner, { n: r.gain }));
      globalThis.scrollTo?.({ top: 0 });
      return;
    }
    if (d.blueprint) {
      if (buyBlueprint(state, d.blueprint).ok) {
        sfx.play('buy');
        say('blueprint', { name: t.blueprints[d.blueprint].name });
        refresh();
      }
      return;
    }
    if (d.jump) {
      (d.jump === 'lab' ? el.labBox : el.gearBox).scrollIntoView({ block: 'start' });
      return;
    }
    if ('bpGo' in d) {
      // 연구 칸 맨 아래 기지 설계도로 내려가 첫 설계도 카드에 초점을 준다
      el.bp.scrollIntoView({ block: 'start' });
      el.bp.querySelector('[data-blueprint]')?.focus({ preventScroll: true });
      flash(el.bp, 'spot', 1600);
      return;
    }
    if (d.amount) {
      amount = d.amount === 'max' ? 'max' : Number(d.amount);
      for (const b of root.querySelectorAll('[data-amount]')) b.setAttribute('aria-pressed', String(b.dataset.amount === d.amount));
      renderLists(true);
      return;
    }
    if (d.buy) {
      const r = buyProducer(state, d.buy, amount);
      if (!r.ok) return;
      track('first-gear');
      sfx.play('buy');
      launch(d.buy);
      if (r.milestone) say('milestone', { name: t.producers[d.buy], n: state.owned[d.buy] });
      refresh();
      flash(el.gear.querySelector(`[data-buy="${d.buy}"]`), r.milestone ? 'milestone' : 'bought');
      return;
    }
    if ('hull' in d) {
      const r = buyHull(state);
      if (!r.ok) return;
      sfx.play(r.demoEnd || r.ending ? 'end' : r.newZone ? 'zone' : 'buy');
      say('hull', { d: r.depth });
      for (const id of r.unlocked) say('unlock', { name: t.producers[id] });
      if (r.newZone) say('zone', { zone: t.zones[r.newZone] });
      if (r.signalOpened) say('signalOpen');
      if (r.outpostOpened) say('outpostOpen', { d: outpostView(state).startDepth.toLocaleString(t.locale) });
      if (r.demoEnd) {
        track('demo-end');
        persist();
        refresh();
        showEnd();
        return;
      }
      if (r.ending) {
        persist();
        refresh();
        showEnding();
        return;
      }
      banner(r.newZone ? `${fill(t.banner, { d: r.depth })} · ${t.zones[r.newZone]}` : fill(t.banner, { d: r.depth }));
      refresh();
      flash(el.sea, 'dive');
      return;
    }
    if (d.research) {
      if (buyResearch(state, d.research).ok) {
        sfx.play('buy');
        say('research', { name: t.research[d.research].name });
        refresh();
      }
      return;
    }
    if (d.branch) {
      if (chooseBranch(state, d.branch, d.pick).ok) {
        sfx.play('buy');
        say('branch', { name: t.branches[d.pick].name });
        refresh();
      }
      return;
    }
    if ('langSwitch' in d) {
      // 진행을 저장하고 다른 언어로 다시 연다 (저장 코드 형식은 언어와 상관없다)
      persist();
      try {
        storage?.setItem(LANG_KEY, lang === 'ko' ? 'en' : 'ko');
      } catch {
        return;
      }
      location.reload();
      return;
    }
    if ('endCopy' in d) {
      const box = el.overlay.querySelector('[data-end-code]');
      box.select();
      copyText(box.value).then((ok) => { if (ok) target.textContent = t.end.copied; });
      return;
    }
    if ('endingContinue' in d) {
      dismissEnding(state);
      persist();
      closeOverlay();
      refresh();
      return;
    }
    if ('endingRestart' in d) {
      showEndingRestart();
      return;
    }
    if ('endingRestartCancel' in d) {
      showEnding();
      return;
    }
    if ('restart' in d) {
      running = false;
      clearStorage(storage);
      location.reload();
      return;
    }
    if ('saveMake' in d) {
      el.code.value = exportSave(state);
      el.code.select();
      copyText(el.code.value).then((ok) => saveMessage(ok ? t.save.copied : '', false));
      return;
    }
    if ('saveLoad' in d) {
      const r = importSave(el.code.value, { demo });
      if (!r.ok) {
        saveMessage(t.save.errors[r.reason], true);
        return;
      }
      replaceState(state, r.state);
      saveToStorage(storage, state, wallClock());
      el.overlay.hidden = true;
      document.documentElement.classList.remove('modal-open');
      refresh();
      if (state.demoEnded) showEnd();
      else if (state.ending && !state.ending.seen) showEnding();
      saveMessage(t.save.loaded, false);
    }
  });

  root.addEventListener('change', (e) => {
    const start = e.target.closest('input[data-start-at]');
    if (start) {
      setStartAt(state, start.value);
      persist();
      return;
    }
    const post = e.target.closest('select[data-crew-post]');
    if (post) {
      const id = post.dataset.crewPost;
      const first = PRODUCER_IDS.filter((p) => isProducerUnlocked(state, p)).at(-1);
      moveCrew(id, post.value, post.value === 'shop' ? (state.crew[id].target ?? first) : null);
      root.querySelector(`select[data-crew-post="${id}"]`)?.focus();
      return;
    }
    const aim = e.target.closest('select[data-crew-target]');
    if (aim) {
      moveCrew(aim.dataset.crewTarget, 'shop', aim.value);
      root.querySelector(`select[data-crew-target="${aim.dataset.crewTarget}"]`)?.focus();
      return;
    }
    if (e.target.closest('input[data-slow-signal]')) {
      view.slowSignal = e.target.checked;
      setSignalSlow(state, view.slowSignal);
      saveView(storage, view);
      return;
    }
    if (e.target.closest('input[data-mute]')) {
      view.muted = e.target.checked;
      sfx.setMuted(view.muted);
      saveView(storage, view);
      return;
    }
    const box = e.target.closest('input[data-view]');
    if (!box) return;
    view[box.dataset.view] = box.checked;
    saveView(storage, view);
    if (globalThis.document) applyView(document.documentElement, view);
  });

  // 데모 끝: 기록과 정식판에서 이어 할 저장 코드
  function showEnd() {
    creatureNode?.remove();
    creatureNode = null;
    el.overlay.innerHTML = `<div class="end-card" role="dialog" aria-modal="true" aria-labelledby="end-title" data-end>
      <div class="end-badge" data-end-badge><svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <circle cx="32" cy="32" r="29" class="bd-ring"/><circle cx="32" cy="32" r="22" class="bd-core"/>
        <path d="M32 14v8M32 42v8M14 32h8M42 32h8" class="bd-tick"/><circle cx="32" cy="32" r="4" class="bd-dot"/></svg>
        <p><small>${t.end.badge}</small><b>${MAX_DEPTH.toLocaleString(t.locale)}m · ${t.zones[SEA.zones.filter((z) => z.from <= MAX_DEPTH).at(-1).id]}</b></p></div>
      <h2 id="end-title">${t.end.title}</h2>
      <p>${t.end.body}</p>
      <div class="end-signal" data-end-signal><span class="sig" aria-hidden="true"><i></i><i></i><i></i></span>
        <p><b>${t.end.signalTitle}</b> ${t.end.signal}</p></div>
      <p class="end-stats" data-end-stats>${fill(t.end.stats, {
    t: dur(state.timeMs / 1000), r: state.returns, c: state.codex.length, total: CREATURE_IDS.length, n: state.records,
  })}</p>
      <label class="end-code"><span>${t.end.codeLabel}</span><textarea readonly rows="3" data-end-code>${exportSave(state)}</textarea></label>
      <button type="button" data-end-copy>${t.end.copy}</button>
      <p class="end-news" data-end-news>${t.end.news}</p>
      <button type="button" class="ghost" data-restart>${t.restart}</button></div>`;
    el.overlay.hidden = false;
    document.documentElement.classList.add('modal-open');
    el.overlay.querySelector('[data-end-copy]').focus();
  }

  // 정식판 엔딩: 관측소 장면과 지나온 길 요약. 계속 보거나, 확인을 거쳐 새로 시작한다
  function showEnding() {
    const v = endingView(state);
    if (!v || !t.ending) return;
    creatureNode?.remove();
    creatureNode = null;
    el.overlay.innerHTML = `<div class="end-card" role="dialog" aria-modal="true" aria-labelledby="ending-title" data-ending>
      <div class="end-badge" data-ending-badge><svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <circle cx="32" cy="32" r="29" class="bd-ring"/><circle cx="32" cy="32" r="22" class="bd-core"/>
        <path d="M32 14v8M32 42v8M14 32h8M42 32h8" class="bd-tick"/><circle cx="32" cy="32" r="4" class="bd-dot"/></svg>
        <p><small>${t.ending.badge}</small><b>${v.depth.toLocaleString(t.locale)}m · ${t.zones[zoneOf(state)]}</b></p></div>
      <h2 id="ending-title">${t.ending.title}</h2>
      <p>${t.ending.body}</p>
      <p class="end-stats" data-ending-stats>${fill(t.ending.stats, {
    d: v.depth.toLocaleString(t.locale), c: v.codex, total: v.codexTotal, r: v.returns, t: dur(v.atMs / 1000),
  })}</p>
      <button type="button" data-ending-continue>${t.ending.continue}</button>
      <button type="button" class="ghost" data-ending-restart>${t.ending.restart}</button></div>`;
    el.overlay.hidden = false;
    document.documentElement.classList.add('modal-open');
    el.overlay.querySelector('[data-ending-continue]').focus();
  }
  // 새로 시작은 저장을 지우니 한 번 더 묻는다. 취소하면 엔딩 화면으로 돌아간다
  function showEndingRestart() {
    if (!t.ending) return;
    el.overlay.innerHTML = `<div class="end-card" role="dialog" aria-modal="true" aria-labelledby="ending-restart-title" data-ending-restart-box>
      <h2 id="ending-restart-title">${t.ending.restartTitle}</h2>
      <p>${t.ending.restartBody}</p>
      <button type="button" data-restart>${t.ending.restartConfirm}</button>
      <button type="button" class="ghost" data-ending-restart-cancel>${t.ending.restartCancel}</button></div>`;
    el.overlay.hidden = false;
    document.documentElement.classList.add('modal-open');
    el.overlay.querySelector('[data-ending-restart-cancel]').focus();
  }

  // 귀환 확인: 진행이 처음으로 돌아가니 한 번 더 묻는다
  let returnFocus = null;
  function openReturn() {
    const r = returnOffer(state);
    returnFocus = document.activeElement;
    el.overlay.innerHTML = `<div class="end-card" role="dialog" aria-modal="true" aria-labelledby="ret-title">
      <h2 id="ret-title">${t.ret.confirmTitle}</h2>
      <p>${fill(t.ret.gain, { n: r.gain, p: Math.round(r.gain * SEA.records.bonusPerRecord * 100) })}</p>
      <p class="ret-hint">${t.ret.hint}</p>
      ${startChoice()}
      <button type="button" data-return-confirm>${t.ret.confirm}</button>
      <button type="button" class="ghost" data-return-cancel>${t.ret.cancel}</button></div>`;
    el.overlay.hidden = false;
    document.documentElement.classList.add('modal-open');
    el.overlay.querySelector('[data-return-confirm]').focus();
  }
  // 정식판 전진 기지: 어디서 다시 시작할지 고른다 (고른 자리는 다음 귀환에도 남는다)
  function startChoice() {
    const o = outpostView(state);
    if (!o) return '';
    const u = t.outpost;
    const pick = (where, label, note) => `<label class="start-pick"><input type="radio" name="start-at" value="${where}" data-start-at ${o.startAt === where ? 'checked' : ''}>
      <span><b>${label}</b><small>${note}</small></span></label>`;
    return `<fieldset class="start-at" data-start-box><legend>${u.legend}</legend>
      ${pick('surface', u.surface, u.surfaceNote)}
      ${pick('outpost', fill(u.outpost, { d: o.startDepth.toLocaleString(t.locale) }), fill(u.outpostNote, { m: o.recordsMult }))}
    </fieldset>`;
  }
  function closeOverlay() {
    el.overlay.hidden = true;
    el.overlay.innerHTML = '';
    document.documentElement.classList.remove('modal-open');
    returnFocus?.focus?.();
  }
  // 신호 고리는 Space로도 누른다 (단추·입력 칸에 있을 때는 그 칸의 Space를 그대로 둔다)
  const onSpace = (e) => {
    if (e.code !== 'Space' || !el.overlay.hidden || signalView(state)?.phase == null) return;
    if (e.target?.closest?.('button, input, select, textarea, summary, a, [contenteditable]')) return;
    e.preventDefault();
    pressSignal();
  };
  globalThis.document?.addEventListener('keydown', onSpace);
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || el.overlay.hidden) return;
    if (el.overlay.querySelector('[data-return-cancel]')) closeOverlay();
    else if (el.overlay.querySelector('[data-ending-restart-box]')) showEnding();
    else if (el.overlay.querySelector('[data-ending]')) { dismissEnding(state); persist(); closeOverlay(); refresh(); }
  });

  function saveMessage(text, isError) {
    el.saveMsg.textContent = text;
    el.saveMsg.classList.toggle('error', isError);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  // 효과용 class를 잠깐 붙였다 뗀다
  const flashTimers = new WeakMap();
  function flash(node, cls, ms = 900) {
    if (!node) return;
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
    const timers = flashTimers.get(node) ?? {};
    clearTimeout(timers[cls]);
    timers[cls] = setTimeout(() => node.classList.remove(cls), ms);
    flashTimers.set(node, timers);
  }

  // 채집 버튼 위로 숫자가 튀어 오른다. 움직임 줄이기에서는 제자리에 잠깐 보였다 사라진다.
  function pop(text) {
    const node = document.createElement('span');
    node.className = 'pop';
    node.textContent = text;
    node.style.setProperty('--dx', `${Math.round((Math.random() - 0.5) * 80)}px`);
    el.fx.append(node);
    setTimeout(() => node.remove(), 1100);
  }

  // 채집 버튼에서 물결이 퍼진다
  function ripple() {
    const node = document.createElement('span');
    node.className = 'ripple';
    el.fx.append(node);
    setTimeout(() => node.remove(), 800);
  }

  let last = now();
  let running = true;
  let sinceSave = 0;
  let hiddenAt = null;
  const persist = () => {
    if (running) saveToStorage(storage, state, wallClock());
  };
  globalThis.addEventListener?.('pagehide', persist);
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      hiddenAt = wallClock();
      persist();
      return;
    }
    // 다시 보이면, 안 보이던 동안은 자리를 비운 것으로 쳐서 계산한다
    last = now();
    if (hiddenAt !== null) {
      const r = applyOffline(state, wallClock() - hiddenAt);
      hiddenAt = null;
      if (r.credits > 0) {
        say('offline', { n: num(r.credits) });
        refresh();
      }
    }
  });

  function frame() {
    if (!running) return;
    const current = now();
    const dt = frameStep(last, current);
    last = current;
    if (state.signal && Boolean(state.signal.slow) !== view.slowSignal) setSignalSlow(state, view.slowSignal);
    const frags = state.signal?.fragments ?? 0;
    tickSea(state, dt);
    if ((state.signal?.fragments ?? 0) > frags) {
      sayFragment(state.signal.fragments, true);
      goalKey = '';
    }
    renderCreature();
    renderSignal();
    sinceSave += dt;
    if (sinceSave >= autosaveMs) {
      sinceSave = 0;
      persist();
    }
    renderHud();
    renderGoal();
    renderLists();
    renderCrew();
    requestAnimationFrame(frame);
  }

  // 이어 하는 게임이면 시작 대사는 건너뛴다
  if (!continuing) say('start');
  track('demo-start');
  if (away.credits > 0) say('offline', { n: num(away.credits) });
  refresh();
  if (state.demoEnded) showEnd();
  else if (state.ending && !state.ending.seen) showEnding();
  // 첫 소리가 늦지 않게 미리 읽는다(꺼 둔 사람은 받지 않는다)
  if (!view.muted) sfx.preload?.();
  requestAnimationFrame(frame);
  return {
    state,
    refresh,
    sound: sfx,
    save: persist,
    stop: () => { running = false; },
    setAmount: (a) => { amount = a; renderLists(true); },
  };
}
