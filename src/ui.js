// 브라우저 화면. 규칙은 sea.js에 있고 여기서는 보여 주고 누른 것만 전한다.
import { SEA } from './balance.js';
import {
  BLUEPRINT_IDS, BRANCH_ZONES, CREATURE_IDS, PRODUCER_IDS, autoTapsPerSec, autopilotShare, boostMult, branchOffer, buyHull, buyProducer,
  blueprintOffer, buyBlueprint, buyResearch, catchCreature, doReturn, returnOffer, chooseBranch, completeZones, createSea, depthOf, grantRewardBoost, hullOffer, incomePerSec, isProducerUnlocked, nextGoal, nextMilestone, producerOffer, producerRate,
  RESEARCH_IDS, claimDaily, dailyOffer, readyCounts, recordsBonus, recordsBonusGain, researchOffer, secondsUntil, tap, tapValue, tickSea, zoneOf, assignCrew, crewOpen, crewView, CREW_POSTS, outpostView, setStartAt, hitSignal, setSignalSlow, signalView, endingView, dismissEnding,
} from './sea.js';
import { applyOfflineAndSave, clearStorage, exportSave, importSave, loadFromStorage, replaceState, saveToStorage } from './save.js';
import { DEFAULT_LANG, LANG_KEY, STRINGS, fill } from './strings.js';
import { formatDuration, formatNumber } from './num.js';
import { BASE, CLAW, FISH, TERRAIN, artUrl, creatureStyle, creatureSvg, iconSvg } from './art.js';
// 채집 캡슐 그림(assets/art/base/capsule.webp)이 있으면 버튼 바탕으로 쓴다
const CAPSULE_ART = artUrl('base', 'capsule');
import { spriteSvg } from './sprites.js';
import { createJuice } from './juice.js';
import { frameStep } from './clock.js';
import { captureFocus, restoreFocus } from './focus.js';
import { seaColors, zoneProgress } from './seacolor.js';
import { VIEW_OPTIONS, applyView, readView, saveView } from './view.js';
import { createSound } from './sound.js';
import { createMusic } from './bgm.js';
import { fleetSpots } from './fleet.js';
import { REWARDED_ADS_ON, createRewardedAds, gameplayStart, gameplayStop, happytime, initCrazyGamesSdk, watchSdkMute } from './ads.js';
import { createNoticeQueue } from './notice.js';

const defaultStorage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

// 누가 말하는지: 탐사는 핀, 연구는 소나, 장비는 볼트
const SPEAKER = { signalOpen: 'stride', signalAuto: 'ponder', signal1: 'stride', signal2: 'ponder', signal3: 'tinker', signal4: 'ponder', signal5: 'stride', outpostOpen: 'tinker', outpostStart: 'stride', crew: 'ponder', crewRest: 'ponder', ret: 'stride', blueprint: 'tinker', creature: 'stride', creatureAgain: 'stride', codexZone: 'ponder', hull: 'stride', zone: 'stride', research: 'ponder', branch: 'ponder', unlock: 'tinker', milestone: 'tinker', offline: 'tinker', start: 'tinker' };
const LOG_LINES = 4;
const TALK_QUEUE = 3;
// 창 밑 자막 띠에 띄우는 큰 사건. 나머지 대사는 화면 낭독기용 목록에만 남는다.
// 처음 3분에는 새 장비·연구·갈래도 알려 줘서 화면이 조용해지지 않게 한다
const SHOWN = new Set(['signalOpen', 'signal1', 'signal2', 'signal3', 'signal4', 'signal5', 'outpostOpen', 'outpostStart', 'start', 'offline', 'hull', 'creature', 'codexZone', 'ret', 'unlock', 'research', 'branch']);
// 1,000m로 내려가려면 있어야 하는 설계도(내압 선체). 귀환 뒤 길 안내는 이걸 사기 전까지만 보인다

const MAX_DEPTH = SEA.hull[SEA.hull.length - 1].depth;

// #227 후보 C: 수량 칩(×1/×10/최대)은 첫 선체 강화 뒤, 또는 이미 한 판을 끝내고 이어 하는 저장에서만 보인다.
// 첫 화면에는 아직 고를 수량이 없는 칩을 띄우지 않는다
export function showAmountChips(state) {
  return state.hull > 0 || state.returns > 0 || state.records > 0;
}

// #227 후보 D: 지금 고를 수 있게 열려 있는 갈래 구역 하나 (없으면 null)
export function openBranchZone(state, b = SEA) {
  for (const zone of Object.keys(b.branches ?? {})) {
    const br = b.branches[zone];
    if (!br || state.branches[zone] || state.hull < br.unlockHull || state.demoEnded) continue;
    return zone;
  }
  return null;
}

export function mount(root, {
  seed = Date.now(), demo = false, lang = DEFAULT_LANG, now = () => performance.now(), wallClock = () => Date.now(),
  storage = defaultStorage(), autosaveMs = 5000, track = () => {}, sound = null, music = null,
} = {}) {
  const t = STRINGS[lang] ?? STRINGS[DEFAULT_LANG];
  const num = (n) => formatNumber(n, t.numberUnits);
  const dur = (sec) => formatDuration(sec, t.timeUnits);
  const view = readView(storage);
  // 보상형 광고가 도는 동안만 쓰는 임시 상태. 둘 다 저장하지 않는다(사용자 설정 view.muted를 건드리지 않음)
  let adPaused = false;
  let adMuted = false;
  let adBusy = false;
  let rewardedAds = null;
  let adNoteTimer = 0;
  // 효과음: 손으로 한 일에만 낸다(자동 운항은 조용히). 끄기는 보기 설정에 남는다
  const sfx = sound ?? createSound({ muted: view.muted, minGapMs: 80 });
  // 배경음: 구역마다 곡을 바꾸고, 첫 탭 뒤에만 틀며, 효과음과 같은 소리 끄기를 따른다(src/bgm.js)
  const bgm = music ?? createMusic({ muted: view.muted });
  // 사용자 설정(view.muted)과 광고 중 임시 음소거(adMuted)를 합쳐 적용한다. 어느 쪽도 저장값을 바꾸지 않는다
  // 포털(CrazyGames)이 소리를 끄라고 한 상태. 게임 안 소리 켜기로도 다시 켜지지 않는다(SDK 요건)
  let portalMuted = false;
  let portalSdk = null;
  let happyDone = false;
  const applyMute = () => {
    const muted = Boolean(view.muted || adMuted || portalMuted);
    sfx.setMuted(muted);
    bgm.setMuted(muted);
  };
  applyMute();
  const unlockMusic = () => bgm.unlock();
  root.addEventListener('pointerdown', unlockMusic, { once: true });
  root.addEventListener('keydown', unlockMusic, { once: true });
  if (globalThis.document) {
    document.documentElement.lang = lang;
    document.title = t.title;
    applyView(document.documentElement, view);
  }
  // 이 브라우저에 저장된 게임이 있으면 이어서 하고, 자리를 비운 동안 모은 것을 더한다
  const state = loadFromStorage(storage, { demo }) ?? createSea({ seed, demo });
  const continuing = Boolean(state.savedAt);
  // 받은 직후 바로 저장해야 자동 저장 전에 새로 고쳐도 같은 구간을 또 받지 않는다
  const away = applyOfflineAndSave(storage, state, state.savedAt, wallClock());
  let amount = 1;

  root.innerHTML = `
    <div class="stage">
    <header class="top">
      <h1>${t.title}</h1>
      <div class="top-actions">
        <button type="button" class="ad-btn" data-ad hidden aria-label="${t.ad.label}">${t.ad.button}</button>
        <button type="button" class="lang" data-lang-switch aria-label="${t.switchLangLabel}">${t.switchLang}</button>
      </div>
    </header>
    <p class="ad-note" data-ad-note role="status" aria-live="polite"></p>
    <section class="hud">
      <div class="hud-credits"><span class="label">${t.credits}</span><strong data-credits></strong><span class="rate" data-rate></span><span class="boost" data-boost></span></div>
      <div class="hud-depth"><span class="label">${t.depth}</span><strong data-depth></strong><span class="zone" data-zone></span></div>
    </section>
    <section class="sea" data-sea aria-label="${t.seaLabel}">
      <div class="scene" data-scene aria-hidden="true">
        <div class="bg-art" data-bg-art hidden></div>
        <div class="bg-art bg-mid" data-bg-mid hidden></div>
        <span class="ray"></span><span class="ray r2"></span><span class="lamp"></span><span class="lamp l2"></span>
        <div class="layer">${'<span class="snow"></span>'.repeat(12)}</div><div class="layer">${'<span class="speck"></span>'.repeat(10)}</div>
        ${TERRAIN}
        <div class="layer">${'<span class="bubble"></span>'.repeat(6)}</div>
        <div class="layer school">${FISH.repeat(4)}</div>
        <div class="base" data-base>${BASE}</div>
        <div class="fleet" data-fleet></div>
        <span class="vignette"></span>
      </div>
      <p class="banner" data-banner aria-hidden="true"></p>
      <button type="button" class="collect${CAPSULE_ART ? ' has-art' : ''}" data-tap aria-label="${t.tapLabel}"${CAPSULE_ART ? ` style="background-image:url('${CAPSULE_ART}')"` : ''}>
        ${CLAW}<span>${t.tap}</span><strong data-tap-value></strong>
      </button>
      <p class="auto-note" data-auto-note></p>
      <button type="button" class="signal" data-signal hidden style="--t:${SEA.signal?.target ?? 0.7}" aria-label="${t.signalUi?.label ?? ''}"><span class="sig-target"></span><span class="sig-ring" data-sig-ring></span></button>
      <p class="signal-note" data-signal-note hidden></p>
      ${SEA.daily ? `<button type="button" class="daily-btn" data-daily hidden aria-label="${t.daily.label}"><span class="daily-ring"></span></button>` : ''}
      <p class="sr-only" data-signal-live aria-live="assertive"></p>
      <div class="found" data-found aria-hidden="true"></div>
      <ul class="sr-only" data-log aria-live="polite" aria-label="${t.log.title}"></ul>
      <div class="fx" data-fx aria-hidden="true"></div>
    </section>
    <div class="talk" data-talk aria-hidden="true"></div>
    <section class="goal" data-goal></section>
    </div>
    <div class="columns">
      <section class="gear" data-gear-box>
        <h2>${t.gear.title}</h2>
        <p class="hint">${fill(t.gear.hint, { p: Math.round(SEA.depthBonusPerHull * 100) })}</p>
        <div class="amount" role="group" aria-label="${t.gear.amount}">
          ${[1, 10, 'max'].map((a) => `<button type="button" data-amount="${a}" aria-pressed="${a === amount}">${a === 'max' ? t.gear.max : `×${a}`}</button>`).join('')}
        </div>
        <div class="gear-list" data-gear></div>
      </section>
      <section class="codex" data-codex-box>
        <h2>${t.codex.title}</h2>
        <p class="hint">${t.codex.hint}</p>
        <div data-codex></div>
      </section>
      <section class="lab" data-lab-box>
        <h2 data-lab-head>${t.lab.title}</h2>
        <p class="hint" data-lab-head>${t.lab.hint}</p>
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
    sea: $('[data-sea]'), bgArt: $('[data-bg-art]'), bgMid: $('[data-bg-mid]'), tapValue: $('[data-tap-value]'), autoNote: $('[data-auto-note]'), fx: $('[data-fx]'),
    goal: $('[data-goal]'), log: $('[data-log]'), gear: $('[data-gear]'), branch: $('[data-branch]'), lab: $('[data-lab]'), crew: $('[data-crew]'), signal: $('[data-signal]'), sigRing: $('[data-sig-ring]'), sigNote: $('[data-signal-note]'), sigLive: $('[data-signal-live]'),
    gearBox: $('[data-gear-box]'), labBox: $('[data-lab-box]'), dockMoney: $('[data-dock-money]'),
    dockGear: $('[data-dock-gear]'), dockLab: $('[data-dock-lab]'), overlay: $('[data-overlay]'),
    code: $('[data-code]'), saveMsg: $('[data-save-msg]'), boost: $('[data-boost]'), fleet: $('[data-fleet]'), base: $('[data-base]'),
    banner: $('[data-banner]'), codex: $('[data-codex]'), bp: $('[data-bp]'), talk: $('[data-talk]'), found: $('[data-found]'),
    daily: $('[data-daily]'), adBtn: $('[data-ad]'), adNote: $('[data-ad-note]'), amountBox: $('.amount'),
  };
  el.jumpGear = $('[data-jump="gear"]');
  el.jumpLab = $('[data-jump="lab"]');
  el.dockNav = $('nav.dock');
  const revealNodes = {
    gear: [el.gearBox],
    lab: [...root.querySelectorAll('[data-lab-head]'), $('[data-branch]'), $('[data-lab]')],
    codex: [$('[data-codex-box]')],
  };
  let revealInit = false;
  const juice = createJuice({ doc: document });

  // ── 승무원 대사 ──
  // 큰 사건(수심 돌파, 첫 발견, 도감 완성, 귀환)만 관측창 밑 한 줄 자막으로 잠깐 띄운다.
  // 겹치면 차례로 보여 주고, 화면 낭독기는 숨은 목록으로 모든 대사를 읽는다.
  const log = [];
  // 자막·발견 카드·배너는 한 줄 대기열로 한 번에 하나만 띄운다 (#229, src/notice.js).
  // 같은 사건(key)은 하나만: 선체 자막과 수심 배너처럼 겹치면 배너·카드 쪽이 남는다.
  // 숨은 대사 목록에는 자막이 밀리거나 바뀌어도 모든 대사가 남는다.
  const notices = createNoticeQueue({ maxPendingTalk: TALK_QUEUE });
  const ALERT_MS = 2800;
  const NOTICE_GAP_MS = 320; // 사라지는 전환(0.3초)이 끝난 뒤 다음 안내를 띄운다
  let noticeTimer = 0;
  function hideNotice(item) {
    (item.kind === 'found' ? el.found : item.kind === 'banner' ? el.banner : el.talk).classList.remove('show');
  }
  function enqueueNotice(item) {
    const r = notices.enqueue(item);
    if (r.replaced) {
      clearTimeout(noticeTimer);
      hideNotice(r.replaced);
    }
    if (r.action === 'show') showNotice(item);
    return r;
  }
  function showNotice(item) {
    item.shown = true;
    let ms = ALERT_MS;
    if (item.kind === 'talk') {
      const line = item.line;
      el.talk.className = `talk crew-${line.who}`;
      el.talk.innerHTML = `<span class="face">${spriteSvg(line.who)}</span><p><b>${t.crew[line.who].name}</b> <span>${line.text}</span></p>`;
      void el.talk.offsetWidth;
      el.talk.classList.add('show');
      // 긴 대사는 조금 더 오래, 뒤에 기다리는 안내가 있으면 조금 빨리
      ms = Math.min(5200, 2200 + line.text.length * 45) - (notices.pending.length ? 600 : 0);
    } else if (item.kind === 'found') {
      if (item.card) renderCard(item.card);
      else renderFound(item.id, item.zone);
      ms = item.ms ?? ALERT_MS;
    } else {
      renderBanner(item.text);
    }
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      if (notices.current !== item) return;
      hideNotice(item);
      const next = notices.finish(item);
      if (next) noticeTimer = setTimeout(() => showNotice(next), NOTICE_GAP_MS);
    }, ms);
  }
  function say(kind, values = {}, key = null) {
    const line = { kind, who: SPEAKER[kind], text: fill(t.log[kind], values) };
    log.unshift(line);
    log.length = Math.min(log.length, LOG_LINES);
    renderLog();
    if (!SHOWN.has(kind)) return;
    enqueueNotice({ kind: 'talk', key: key ?? `talk:${kind}:${line.text}`, line });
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
    return (recent.length / (span / 1000)) * tapValue(state);
  }
  function renderHud() {
    const rate = incomePerSec(state);
    el.credits.textContent = num(state.credits);
    el.dockMoney.textContent = el.credits.textContent;
    el.rate.textContent = `+${num(rate)}${t.perSec}`;
    el.depth.textContent = `${depthOf(state).toLocaleString(t.locale)}${t.meters}`;
    const zone = zoneOf(state);
    el.zone.textContent = t.zones[zone];
    if (el.sea.dataset.zone !== zone) {
      // 구역마다 먼 배경 그림(assets/art/bg/<구역>-far.webp)이 있으면 깔고, 없으면 SVG 지형만 (docs/art-direction.md)
      // 중간 층(<구역>-mid.png 또는 .webp)까지 있으면 SVG 지형은 통째로 숨긴다
      for (const [node, layer, cls] of [[el.bgArt, 'far', 'has-bg-art'], [el.bgMid, 'mid', 'has-mid-art']]) {
        const bg = artUrl('bg', `${zone}-${layer}`);
        node.hidden = !bg;
        node.style.backgroundImage = bg ? `url("${bg}")` : '';
        el.sea.classList.toggle(cls, Boolean(bg));
      }
    }
    el.sea.dataset.zone = zone;
    bgm.setZone(zone);
    const d = depthOf(state);
    if (d !== seaDepth) {
      seaDepth = d;
      const c = seaColors(d);
      for (const [k, v] of Object.entries({ '--depth': String(Math.min(1, d / 1000)), '--sea-top': c.top, '--sea-bot': c.bot,
        '--far': c.far, '--mid': c.mid, '--near': c.near, '--pz': zoneProgress(d, SEA.zones, MAX_DEPTH).toFixed(3) })) el.sea.style.setProperty(k, v);
    }
    el.tapValue.textContent = `+${num(tapValue(state) * boostMult(state))}`;
    el.autoNote.textContent = autoTapsPerSec(state) > 0 ? fill(t.autoTapping, { p: Math.round(autopilotShare(state) * 100) }) : '';
    el.boost.textContent = state.boostMs > 0 ? fill(t.boost, { m: SEA.discovery.boostMult, t: dur(Math.ceil(state.boostMs / 1000)) }) : '';
    el.sea.classList.toggle('boosted', state.boostMs > 0);
    renderAd();
  }

  // ── 바다 장면: 산 장비가 떠다닌다(종류마다 셋까지, 나머지는 ×N) ──
  let fleetKey = '';
  function renderFleet() {
    const key = JSON.stringify(state.owned);
    if (key === fleetKey) return;
    fleetKey = key;
    const items = [];
    PRODUCER_IDS.forEach((id, p) => {
      const n = state.owned[id];
      for (let k = 0; k < Math.min(3, n); k++) items.push({ id, p, k, n });
    });
    // 자리는 fleet.js가 겹치지 않게 정한다. 같은 장비 목록이면 같은 자리다(#202).
    const spots = fleetSpots(items);
    const parts = items.map(({ id, p, k, n }, i) => {
      const tag = k === 0 && n > 3 ? `<span class="count">×${num(n)}</span>` : '';
      return `<span class="float" style="left:${spots[i].left}%;top:${spots[i].top}%;--bob:${(p + k) % 3}">${iconSvg(id)}${tag}</span>`;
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

  // 처음 잡은 생물 카드와 수심 돌파 배너는 관측창 위 같은 자리에 뜬다(top 14px·12px).
  // 자막까지 한 대기열이라 셋이 겹치지 않고 차례로 뜬다 (#215, #229).
  // 처음 잡은 생물: 이름·한 줄 설명·도감 몇 마리째인지를 2~3초 보여 준다 (누르기는 막지 않는다)
  function renderFound(id, zone) {
    const ids = CREATURE_IDS.filter((x) => SEA.creatures[x] === zone);
    const n = ids.filter((x) => state.codex.includes(x)).length;
    el.found.innerHTML = `<span class="art" style="${creatureStyle(id)}">${creatureSvg(id)}</span>
      <span class="found-text"><small>${t.found.title}</small><b>${t.creatures[id].name}</b><span>${t.creatures[id].desc}</span>
      <em>${fill(t.found.count, { zone: t.zones[zone], n, total: ids.length })}</em></span>`;
    el.found.classList.remove('show');
    void el.found.offsetWidth;
    el.found.classList.add('show');
  }
  // 발견 카드 자리에 뜨는 다른 카드(돌아온 보고서, 오늘의 관측, #245)
  function renderCard({ cls, title, head, body, note }) {
    el.found.innerHTML = `<span class="art card-mark ${cls}" aria-hidden="true"></span>
      <span class="found-text"><small>${title}</small><b>${head}</b>${body ? `<span>${body}</span>` : ''}${note ? `<em>${note}</em>` : ''}</span>`;
    el.found.classList.remove('show');
    void el.found.offsetWidth;
    el.found.classList.add('show');
  }
  // 자리 비운 수입: 짧으면 자막 한 줄, reportMinMs를 넘으면 돌아온 보고서 카드 (#245)
  function awayNotice(r) {
    if (!(r.credits > 0)) return;
    say('offline', { n: num(r.credits) }, 'offline-report');
    if (r.ms < (SEA.offline.reportMinMs ?? Infinity)) return;
    enqueueNotice({ kind: 'found', key: 'offline-report', ms: 5200, card: {
      cls: 'card-report', title: t.report.title, head: `+${num(r.credits)}`,
      body: fill(t.report.body, { t: dur(Math.round(r.ms / 1000)), n: num(r.credits) }) } });
  }
  function foundCard(id, zone) {
    enqueueNotice({ kind: 'found', key: `creature:${id}`, id, zone });
  }
  function renderBanner(text) {
    el.banner.textContent = text;
    el.banner.classList.remove('show');
    void el.banner.offsetWidth;
    el.banner.classList.add('show');
  }
  function banner(text, key = null) {
    enqueueNotice({ kind: 'banner', key: key ?? `banner:${text}`, text });
  }

  // ── 도감 ──
  // 도감 그림은 그 카드가 화면 가까이(위아래 200px) 왔을 때만 받는다(#174). data-src → src
  // 첫 손짓(누르기·스크롤·키) 전에는 지금 화면에 들어와 있는 카드만 받는다: 화면이 빽빽해져
  // 도감이 첫 화면에 가까워져도(#227 후보 C로 장비 칸이 짧아짐) 아무것도 하기 전에 화면 밖 생물 그림을 받지 않는다(#194)
  const showArt = (card) => { for (const im of card.querySelectorAll('img[data-src]')) { im.src = im.dataset.src; im.removeAttribute('data-src'); } };
  const hasWatch = typeof IntersectionObserver === 'function';
  const codexArt = (entries) => {
    for (const e of entries) if (e.isIntersecting) { codexWatch.unobserve(e.target); showArt(e.target); }
  };
  let codexWatch = hasWatch ? new IntersectionObserver(codexArt, { rootMargin: '0px' }) : null;
  let codexWide = false;
  const widenCodex = () => {
    if (codexWide || !hasWatch) return;
    codexWide = true;
    codexWatch.disconnect();
    codexWatch = new IntersectionObserver(codexArt, { rootMargin: '200px 0px' });
    for (const card of el.codex.querySelectorAll('.codex-card')) if (card.querySelector('img[data-src]')) codexWatch.observe(card);
  };
  for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll']) globalThis.addEventListener?.(ev, widenCodex, { once: true, passive: true });
  let codexKey = '';
  function renderCodex() {
    const allZones = [...new Set(CREATURE_IDS.map((id) => SEA.creatures[id]))];
    // 첫 화면 단계적 열기(#227 A): 지금 구역까지와, 한 마리라도 찾은 구역만 보인다. 아래 구역은 내려가면 열린다
    const here = SEA.zones.findIndex((z) => z.id === zoneOf(state));
    const zones = allZones.filter((zone) => SEA.zones.findIndex((z) => z.id === zone) <= here
      || CREATURE_IDS.some((id) => SEA.creatures[id] === zone && state.codex.includes(id)));
    const key = JSON.stringify([state.codex, lang, zones]);
    if (key === codexKey) return;
    codexKey = key;
    renderReveal();
    const done = completeZones(state);
    el.codex.innerHTML = zones.map((zone) => {
      const ids = CREATURE_IDS.filter((id) => SEA.creatures[id] === zone);
      const found = ids.filter((id) => state.codex.includes(id)).length;
      const status = done.includes(zone) ? fill(t.codex.zoneDone, { p: Math.round(SEA.discovery.codexZoneBonus * 100) })
        : fill(t.codex.found, { n: found, total: ids.length });
      const cards = ids.map((id) => (state.codex.includes(id)
        ? `<li class="codex-card"><span class="art" style="${creatureStyle(id)}">${creatureSvg(id, { lazy: true })}</span><span class="txt"><b>${t.creatures[id].name}</b><small>${t.creatures[id].desc}</small></span></li>`
        : `<li class="codex-card unknown"><span class="art">${creatureSvg(id, { lazy: true })}</span><span class="txt"><b>${t.codex.unknown}</b><small>${fill(t.codex.where, { zone: t.zones[zone] })}</small></span></li>`)).join('');
      return `<div class="codex-zone${done.includes(zone) ? ' done' : ''}" data-zone="${zone}"><h3>${t.zones[zone]} <span>${status}</span></h3><ul>${cards}</ul></div>`;
    }).join('');
    for (const card of el.codex.querySelectorAll('.codex-card')) {
      if (codexWatch) codexWatch.observe(card);
      else showArt(card);
    }
  }

  // 다음으로 필요한 관문 설계도(#245): 선체 표에서 아직 없는 requires 중 가장 얕은 것.
  // first는 판의 첫 관문(데모 800m 내압 선체)인지, aboveDepth는 막히는 수심(그 위 단계)
  function neededBlueprint() {
    let first = true;
    for (let i = 1; i < SEA.hull.length; i++) {
      const id = SEA.hull[i].requires;
      if (!id) continue;
      if (!state.blueprints.includes(id)) return { id, first, aboveDepth: SEA.hull[i - 1].depth };
      first = false;
    }
    return null;
  }

  // ── 다음 목표 하나 (#134) ──
  // 목표 카드는 지금 가장 먼저 할 일 하나만 크게 보여 준다(nextGoal). 다른 선택을
  // 막지는 않는다: 장비 목표일 때도 선체 강화는 살 수 있을 때만 작은 보조 줄로 남아 있고(#227 후보 C),
  // 장비·연구 칸의 버튼도 그대로다. 버튼은 목표가 바뀔 때만 다시 만들고
  // (누르는 도중에 바뀌지 않게), 막대·진행도 숫자·남은 시간만 매 프레임 고친다.
  let goalKey = '';
  function renderGoal() {
    const g = nextGoal(state);
    const o = g.hull ?? hullOffer(state);
    if (o?.depth != null) prefetchZoneArt(zoneAt(o.depth));
    const r = returnOffer(state);
    // 귀환은 다음 수심이 설계도로 막혔을 때만 크게 권하고, 그 밖엔 작은 보조 버튼, 끝 수심에선 숨긴다
    const retOpen = r.reason !== 'depth' && r.reason !== 'demo-ended' && o.reason !== 'max';
    const retBig = retOpen && o.reason === 'blueprint';
    // 설계도가 어디 있는지: 첫 귀환 뒤 목표 칸에서 한 줄로 알려 주고 연구 칸의 설계도로 이어 준다.
    // 설계도로 막혔을 때는 귀환 카드가 그 자리를 쓰므로 겹치지 않게 비운다. 승무원 자막 띠에도 올리지 않는다
    // 첫 관문(내압 선체)은 첫 귀환 뒤 늘 알리고, 다음 관문(정식판 열수 격벽)은 기록으로 살 수 있을 때 알린다 (#245)
    const need = neededBlueprint();
    const guide = !retBig && state.returns > 0 && Boolean(need) && (need.first || state.records >= SEA.blueprints[need.id].cost);
    // #227 후보 D: 갈래가 열렸는데 갈래 카드가 첫 화면 밖인 좁은 화면(900px 미만)에서 목표 칸이 알리고 그 자리로 데려간다.
    // 넓은 화면은 갈래 카드가 옆 칸에 보이므로 CSS가 이 안내를 숨긴다
    const branch = openBranchZone(state);
    const key = JSON.stringify([g.kind, g.id ?? null, g.reason === 'money' ? null : g.reason, g.cost, o.depth, o.cost, o.have, retOpen, retBig, guide, branch, lang]);
    if (key !== goalKey) {
      goalKey = key;
      const ret = !retOpen ? '' : retBig ? `
      <div class="ret"><p class="ret-gain" data-ret-gain></p><p class="ret-hint">${t.ret.hint}</p>
        <button type="button" class="up ret-btn" data-return>${t.ret.button}</button></div>` : `
      <div class="ret ret-sub"><button type="button" class="ret-link" data-return>${t.ret.button}</button><small class="ret-gain" data-ret-gain></small></div>`;
      const bpGuide = !guide ? '' : `
      <button type="button" class="bp-guide" data-bp-go><span class="bp-guide-main"><b>${t.bp.go}</b><small>${t.bp.guide}</small></span></button>`;
      const branchGuide = !branch ? '' : `
      <button type="button" class="branch-guide" data-branch-go="${branch}"><span class="branch-guide-main"><b>${fill(t.lab.branch, { zone: t.zones[branch] })}</b><small>${t.lab.branchGoHint}</small></span></button>`;
      if (g.kind === 'max') {
        el.goal.innerHTML = `<p class="goal-note">${t.goal.max}</p>${ret}${bpGuide}${branchGuide}`;
      } else if (g.kind === 'producer') {
        el.goal.innerHTML = `
      <div class="goal-head"><span class="label">${t.goal.title}</span><strong>${t.producers[g.id]}</strong></div>
      <div class="bar"><div class="fill" data-goal-fill></div></div>
      <div class="goal-foot"><small><span data-goal-progress></span> · <span data-goal-note></span></small>
        <button type="button" class="up" data-goal-buy="${g.id}" ${g.ok ? '' : 'disabled'}>${t.goal.buyGear}<strong>${num(g.cost)}</strong></button></div>
      <div class="goal-alt"${o.ok ? '' : ' hidden'}><span>${t.goal.nextDepth} ${o.depth.toLocaleString(t.locale)}${t.meters}</span>
        <button type="button" class="ret-link" data-hull ${o.ok ? '' : 'disabled'}>${t.goal.buy} ${num(o.cost)}</button></div>${ret}${bpGuide}${branchGuide}`;
      } else {
        el.goal.innerHTML = `
      <div class="goal-head"><span class="label">${t.goal.title}</span><strong>${o.depth.toLocaleString(t.locale)}${t.meters}</strong><span class="zone">${t.zones[zoneAt(o.depth)]}</span></div>
      <div class="bar"><div class="fill" data-goal-fill></div></div>
      <div class="goal-foot"><small><span data-goal-progress></span> · <span data-goal-note></span></small>
        <button type="button" class="up" data-hull ${o.ok ? '' : 'disabled'}>${t.goal.buy}<strong>${num(o.cost)}</strong></button></div>${ret}${bpGuide}${branchGuide}`;
      }
    }
    if (retOpen) {
      el.goal.querySelector('[data-ret-gain]').textContent = fill(t.ret.gain, { n: r.gain, p: Math.round(recordsBonusGain(state.records, r.gain, SEA) * 100) });
      el.goal.querySelector('[data-return]').disabled = !r.ok;
    }
    if (g.kind === 'max') return;
    const wait = secondsUntil(state, g.cost, SEA, manualPerSec(), true);
    el.goal.querySelector('[data-goal-fill]').style.width = `${Math.min(100, (state.credits / g.cost) * 100).toFixed(1)}%`;
    el.goal.querySelector('[data-goal-progress]').textContent = fill(t.goal.progress, { have: num(g.have), cost: num(g.cost) });
    el.goal.querySelector('[data-goal-note]').textContent = g.reason === 'signal' ? fill(t.signalUi.need, { n: o.have, need: o.need })
      : g.reason === 'blueprint' ? t.goal.blueprint
      : wait === 0 ? (g.kind === 'producer' ? t.goal.readyGear : t.goal.ready)
        : Number.isFinite(wait) ? fill(t.goal.eta, { t: dur(wait) }) : t.goal.noIncome;
    const main = el.goal.querySelector('[data-goal-buy], .goal-foot [data-hull]');
    if (main) main.disabled = !g.ok;
    // #227 후보 C: 선체 강화 보조 줄은 지금 살 수 있을 때만 보인다(못 사는 동안에는 줄 자체를 숨긴다).
    // 카드를 다시 만들지 않고 hidden만 바꿔, 누르려던 버튼이 사라지지 않게 한다
    const altRow = el.goal.querySelector('.goal-alt');
    if (altRow) altRow.hidden = !o.ok;
    const alt = altRow?.querySelector('[data-hull]');
    if (alt) alt.disabled = !o.ok;
  }

  // ── 목록(장비·연구·설계도) 다시 그리기 ──
  // 카드의 '모양'(어떤 줄이 있는지)이 바뀔 때만 새로 만들고, 가격·살 수 있음처럼 자주 바뀌는 값은
  // 그 자리에서 고친다. 매 프레임 innerHTML을 다시 만들면 누르려던 버튼이 사라져 초점이 풀리고
  // 클릭이 빗나간다 (#137). 글자·숨김은 바뀔 때만 써서 화면을 다시 잡지 않는다.
  const written = new WeakMap();
  function setText(node, text) {
    if (!node) return;
    const s = String(text);
    if (written.get(node) === s) return;
    written.set(node, s);
    node.textContent = s;
  }
  function setStyle(node, prop, value) {
    if (!node || node.style[prop] === value) return;
    node.style[prop] = value;
  }
  function setFlag(node, prop, value) {
    if (!node || node[prop] === value) return;
    node[prop] = value;
  }

  // ── 기지 설계도: 첫 귀환 뒤에 보인다 ──
  let bpShape = '';
  function renderBlueprints(force = false) {
    const show = !(state.returns === 0 && state.records === 0);
    if (force || show !== (bpShape === 'show')) {
      bpShape = show ? 'show' : 'hide';
      if (!show) {
        el.bp.innerHTML = '';
        return;
      }
      const cards = BLUEPRINT_IDS.map((id) => `<button type="button" class="lab-card" data-blueprint="${id}">
        <span class="lab-head"><span class="g-name">${t.blueprints[id].name}</span><strong data-bp-cost></strong></span>
        <small>${fill(t.blueprints[id].desc, { base: Math.round(SEA.offline.efficiency * 100), plus: Math.round((SEA.offline.efficiency + (SEA.blueprints[id].effect.offlineEfficiency ?? 0)) * 100) })}</small></button>`).join('');
      el.bp.innerHTML = `<h2>${t.bp.title}</h2><p class="hint" data-bp-hint></p>
        <p class="bp-records" data-records></p><div class="lab-list">${cards}</div>`;
    }
    if (!show) return;
    // 안내 숫자는 실제 배수와 같은 recordsBonus로 계산한다 (정식판 체감 구간 포함)
    setText(el.bp.querySelector('[data-bp-hint]'), fill(t.bp.hint, { p: Math.round(recordsBonusGain(state.records, 1, SEA) * 100) }));
    setText(el.bp.querySelector('[data-records]'), fill(t.bp.records, { n: state.records, p: Math.round(recordsBonus(state.records, SEA) * 100) }));
    for (const card of el.bp.querySelectorAll('[data-blueprint]')) {
      const o = blueprintOffer(state, card.dataset.blueprint);
      const owned = o.reason === 'owned';
      card.classList.toggle('owned', owned);
      setFlag(card, 'disabled', !o.ok);
      setText(card.querySelector('[data-bp-cost]'), owned ? t.bp.owned : fill(t.bp.cost, { n: o.cost }));
    }
  }

  const zoneAt = (depth) => SEA.zones.reduce((z, x) => (depth >= x.from ? x.id : z), SEA.zones[0].id);
  // 다음 선체 수심이 새 구역이면 그 구역 배경을 미리 받아 둬요. 내려가는 순간 빈 바다가 보이지 않게,
  // 그러면서도 첫 화면에서는 지금 구역 그림만 받게 해요. 한 파일 빌드의 data URI는 받을 게 없어 건너뛰어요
  const prefetched = new Set();
  function prefetchZoneArt(zone) {
    if (!zone || prefetched.has(zone) || zone === el.sea.dataset.zone) return;
    prefetched.add(zone);
    if (typeof Image !== 'function') return;
    for (const layer of ['far', 'mid']) {
      const url = artUrl('bg', `${zone}-${layer}`);
      if (!url || url.startsWith('data:')) continue;
      try { new Image().src = url; } catch { /* 무시 */ }
    }
  }

  // ── 장비 ──
  let gearShape = '';
  function renderGear(force = false) {
    // #227 후보 C: 수량 칩은 첫 선체 강화 뒤(또는 이어 하는 저장)에만 보인다. 숨길 때는 수량을 ×1로 되돌린다
    const showAmount = showAmountChips(state);
    setFlag(el.amountBox, 'hidden', !showAmount);
    if (!showAmount && amount !== 1) {
      amount = 1;
      for (const b of root.querySelectorAll('[data-amount]')) b.setAttribute('aria-pressed', String(b.dataset.amount === '1'));
    }
    const shape = JSON.stringify([PRODUCER_IDS.filter((id) => isProducerUnlocked(state, id)), state.demo]);
    if (force || shape !== gearShape) {
      gearShape = shape;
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
        rows.push(`
        <button type="button" class="gear-row" data-buy="${id}">
          <span class="g-icon g-${id}">${iconSvg(id)}</span>
          <span class="g-main">
            <span class="g-name">${t.producers[id]} <em data-owned></em></span>
            <small data-each></small>
            <span class="ms" data-ms><span data-ms-fill></span></span><small data-ms-note></small>
          </span>
          <span class="g-cost"><strong data-cost></strong><small data-payback></small></span>
        </button>`);
      }
      el.gear.innerHTML = rows.join('');
    }
    for (const row of el.gear.querySelectorAll('[data-buy]')) {
      const id = row.dataset.buy;
      const o = producerOffer(state, id, amount);
      const n = state.owned[id];
      const next = nextMilestone(n);
      const prev = [0, ...SEA.milestones].filter((m) => m <= n).pop();
      const pct = next ? ((n - prev) / (next - prev)) * 100 : 100;
      const each = n > 0 ? producerRate(state, id) / n : o.gain / o.count;
      setFlag(row, 'disabled', !o.ok);
      setText(row.querySelector('[data-owned]'), fill(t.gear.owned, { n }));
      setText(row.querySelector('[data-each]'), `${fill(t.gear.each, { n: num(each) })}${n ? ` · ${fill(t.gear.total, { n: num(producerRate(state, id)) })}` : ''}`);
      setStyle(row.querySelector('[data-ms]'), 'display', next ? '' : 'none');
      setStyle(row.querySelector('[data-ms-note]'), 'display', next ? '' : 'none');
      if (next) {
        setStyle(row.querySelector('[data-ms-fill]'), 'width', `${pct.toFixed(0)}%`);
        setText(row.querySelector('[data-ms-note]'), fill(t.gear.milestone, { n: next }));
      }
      setText(row.querySelector('[data-cost]'), o.count > 1 ? `×${o.count} ${num(o.cost)} · ${fill(t.gear.eachCost, { n: num(producerOffer(state, id, 1).cost) })}` : num(o.cost));
      setText(row.querySelector('[data-payback]'), fill(t.gear.payback, { t: dur(o.payback) }));
    }
  }

  // ── 연구와 갈래 ──
  let labShape = '';
  function renderLab(force = false) {
    const shape = JSON.stringify([
      Object.keys(SEA.research).filter((id) => researchOffer(state, id).reason !== 'owned').map((id) => `${id}:${researchOffer(state, id).reason === 'locked' ? 'l' : 'o'}`),
      BRANCH_ZONES.filter((zone) => branchOffer(state, zone).ok),
      state.research.length > 0,
    ]);
    if (force || shape !== labShape) {
      labShape = shape;
      el.branch.innerHTML = BRANCH_ZONES.map((zone) => {
        const b = branchOffer(state, zone);
        if (!b.ok) return '';
        return `<div class="branch"><strong>${fill(t.lab.branch, { zone: t.zones[zone] })}</strong><small>${t.lab.branchHint}</small>
        <div class="branch-picks">${b.options.map((pick) => `
          <button type="button" class="up" data-branch="${zone}" data-pick="${pick}">${t.branches[pick].name}
            <small>${t.branches[pick].desc}</small><small data-gain></small></button>`).join('')}
        </div></div>`;
      }).join('');
      const cards = [];
      let teaser = false;
      for (const id of Object.keys(SEA.research).sort((a, b) => SEA.research[a].cost - SEA.research[b].cost)) {
        const o = researchOffer(state, id);
        if (o.reason === 'owned') continue;
        if (o.reason === 'locked') {
          if (teaser) continue;
          teaser = true;
          cards.push(`<div class="lab-card locked"><span class="g-name">???</span><small>${fill(t.lab.locked, { d: SEA.hull[o.unlockHull].depth })}</small></div>`);
          continue;
        }
        cards.push(`
        <button type="button" class="lab-card" data-research="${id}">
          <span class="lab-head"><span class="g-name">${t.research[id].name}</span><strong data-cost></strong></span><small>${t.research[id].desc}</small>
          <small class="lab-pay" data-pay></small>
        </button>`);
      }
      if (state.research.length) cards.push('<p class="lab-done" data-lab-done></p>');
      el.lab.innerHTML = cards.join('');
    }
    for (const card of el.lab.querySelectorAll('[data-research]')) {
      const o = researchOffer(state, card.dataset.research);
      setFlag(card, 'disabled', !o.ok);
      setText(card.querySelector('[data-cost]'), num(o.cost));
      const pay = card.querySelector('[data-pay]');
      const parts = [];
      if (Number.isFinite(o.payback)) parts.push(fill(t.gear.payback, { t: dur(o.payback) }));
      if (o.tapGain > 0) parts.push(fill(t.lab.tapGain, { n: num(o.tapGain) }));
      // 자동 운항은 '1초에 4번'이 커 들리지만 실제 몫은 수입의 일부다. 그 몫을 같이 보여 준다
      if (card.dataset.research === 'autopilot' && o.gain > 0) {
        parts.push(fill(t.lab.share, { p: Math.round((o.gain / (incomePerSec(state) / boostMult(state) + o.gain)) * 100) }));
      }
      setStyle(pay, 'display', parts.length ? '' : 'none');
      if (parts.length) setText(pay, parts.join(' · '));
    }
    setText(el.lab.querySelector('[data-lab-done]'), fill(t.lab.done, { n: state.research.length }));
    for (const zone of BRANCH_ZONES) {
      const b = branchOffer(state, zone);
      if (!b.ok) continue;
      for (const pick of b.options) {
        setText(el.branch.querySelector(`[data-branch="${zone}"][data-pick="${pick}"] [data-gain]`), fill(t.lab.gainNow, { n: num(b.gains[pick]) }));
      }
    }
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

  // 돈이나 가진 것이 바뀌었을 때만 값을 다시 세어 넣는다 (카드는 renderGear·renderLab이
  // 모양이 바뀔 때만 새로 만든다). 지문이 그대로면 아무것도 만지지 않는다
  let listStamp = '';
  function renderLists(force = false) {
    const stamp = JSON.stringify([state.credits, state.owned, state.hull, state.branches, state.research,
      state.records, state.blueprints, state.returns, amount, num(incomePerSec(state))]);
    if (!force && stamp === listStamp) return;
    // 값이 바뀌며 누르고 있던 버튼이 비활성이 되면(잔액이 떨어졌다) 브라우저가 초점을 body로 돌려놓는다.
    // 그릴 때마다 누르던 것을 적어 두고, 초점이 사라졌으면 살 수 있는 옆 카드로 옮긴다 (#137)
    const focus = captureFocus(globalThis.document);
    listStamp = stamp;
    renderReveal();
    renderDaily();
    renderGear(force);
    renderLab(force);
    renderBlueprints(force);
    renderCrew();
    const { gear: g, lab: l } = readyCounts(state, amount);
    el.dockGear.textContent = g ? fill(t.dockReady, { n: g }) : '';
    el.dockLab.textContent = l ? fill(t.dockReady, { n: l }) : '';
    restoreFocus(globalThis.document, focus);
  }

  // 첫 화면 단계적 열기 (#227 후보 A): 새 판 첫 화면은 바다 창·채집·다음 목표만.
  // 장비는 첫 장비를 산 뒤, 연구는 첫 연구를 살 수 있게 되거나 첫 선체 강화 뒤,
  // 도감은 첫 생물을 찾은 뒤 열린다. 한 번 열린 칸은 이번 화면에서 다시 닫히지 않고,
  // 이어 하는 저장(귀환·기록이 있는 판)은 처음부터 다 열려 있다. 저장·보기 설정은 늘 보인다
  const shown = { gear: false, lab: false, codex: false };
  function renderReveal() {
    const veteran = state.returns > 0 || state.records > 0 || state.hull > 0;
    const want = {
      gear: veteran || PRODUCER_IDS.some((id) => state.owned[id] > 0),
      lab: veteran || state.research.length > 0 || (!shown.lab && RESEARCH_IDS.some((id) => researchOffer(state, id).ok)),
      codex: veteran || state.codex.length > 0,
    };
    const first = !revealInit;
    revealInit = true;
    for (const k of Object.keys(shown)) {
      if (shown[k] || !want[k]) continue;
      shown[k] = true;
      if (!first) for (const n of revealNodes[k]) { n.classList.remove('reveal-in'); void n.offsetWidth; n.classList.add('reveal-in'); }
    }
    for (const k of Object.keys(shown)) for (const n of revealNodes[k]) n.hidden = !shown[k];
    el.jumpGear.hidden = !shown.gear;
    el.jumpLab.hidden = !shown.lab;
    el.dockNav.hidden = !shown.gear && !shown.lab;
    // 큰 모니터 두 단(1560px~)에서 오른쪽 칸이 아직 하나도 안 열렸으면 오른쪽이 텅 비므로,
    // 그동안은 바다 창·목표를 가운데 한 단으로 둔다. 첫 칸이 열리면 두 단으로 펼쳐진다
    root.classList.toggle('first-screen', !shown.gear && !shown.lab && !shown.codex);
  }

  // 오늘의 관측 (#245, 정식판): 하루 한 번 바다 창에 관측 신호가 뜬다. 첫 화면(칸이 다 닫힘)에는 띄우지 않는다
  const pad2 = (n) => String(n).padStart(2, '0');
  const today = () => { const d = new Date(wallClock()); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  function renderDaily() {
    if (!el.daily) return;
    const show = !root.classList.contains('first-screen') && dailyOffer(state, today()).ok;
    if (el.daily.hidden === show) el.daily.hidden = !show;
  }

  // 사고 난 뒤 다시 그려도 누르고 있던 버튼에 초점이 남게, 그리기 전에 초점이 간 곳을 적어 두고
  // 그린 뒤 같은 자리로 돌려준다 (#137). 목록은 '모양'이 바뀔 때만 새로 만들고(제자리 갱신),
  // 저장 코드를 불러와 판이 통째로 바뀌는 때만 force로 다시 만든다
  function refresh(force = false) {
    const focus = captureFocus(globalThis.document);
    listStamp = '';
    goalKey = '';
    renderHud();
    renderGoal();
    renderLists(force);
    renderLog();
    renderFleet();
    renderCodex();
    renderCreature();
    renderSignal();
    restoreFocus(globalThis.document, focus);
  }

  // ── 누르기 ──
  root.addEventListener('click', (e) => {
    if (adPaused) { e.preventDefault(); return; }
    const target = e.target.closest('button');
    if (!target) return;
    const d = target.dataset;
    if ('ad' in d) {
      if (adBusy || state.boostMs > 0 || !rewardedAds) return;
      el.adNote.textContent = '';
      clearTimeout(adNoteTimer);
      setAdBusy(true);
      rewardedAds.showRewarded().then((r) => {
        // unavailable·busy는 onAdEnd를 안 부르므로 여기서 버튼을 되돌린다(실패 안내는 error만 onAdEnd에서)
        if (r.reason === 'unavailable' || r.reason === 'busy') {
          setAdBusy(false);
          if (r.reason === 'unavailable') showAdNote(t.ad.fail);
        }
      });
      return;
    }
    if ('signal' in d) {
      pressSignal();
      return;
    }
    if ('daily' in d) {
      const r = claimDaily(state, today());
      if (r.ok) {
        persist();
        enqueueNotice({ kind: 'found', key: 'daily', ms: 4600, card: {
          cls: 'card-daily', title: fill(t.daily.title, { n: r.streak }),
          head: r.records ? fill(t.daily.gainRecords, { r: r.records }) : t.daily.gain, note: t.daily.tomorrow } });
      }
      refresh();
      return;
    }
    if ('tap' in d) {
      const r = tap(state);
      if (r.ok) {
        sfx.play('tap');
        noteTap();
        pop(`+${num(r.value)}`);
        ripple();
        flash(target, 'squish', 240);
        juice.fly(target, el.credits, 2, () => flash(el.credits, 'bump', 320));
      }
      renderHud();
      return;
    }
    if (d.creature) {
      const r = catchCreature(state);
      if (!r.ok) return;
      const v = { name: t.creatures[r.id].name, t: dur(SEA.discovery.boostMs / 1000), m: SEA.discovery.boostMult };
      sfx.play(r.isNew ? 'found' : 'tap');
      say(r.isNew ? 'creature' : 'creatureAgain', v, r.isNew ? `creature:${r.id}` : null);
      if (r.isNew) foundCard(r.id, r.zone);
      if (r.zoneDone) {
        say('codexZone', { zone: t.zones[r.zone], p: Math.round(SEA.discovery.codexZoneBonus * 100) }, `codexZone:${r.zone}`);
        banner(fill(t.log.codexZone, { zone: t.zones[r.zone], p: Math.round(SEA.discovery.codexZoneBonus * 100) }), `codexZone:${r.zone}`);
      }
      pop(t.creatures[r.id].name);
      juice.burst(target, r.isNew ? 12 : 7, 'juice-spark glow');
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
      say('ret', { n: r.gain }, `ret:${r.gain}`);
      if (r.from === 'outpost') say('outpostStart', { d: outpostView(state).startDepth.toLocaleString(t.locale) });
      persist();
      refresh();
      flash(el.sea, 'surface', 1600);
      banner(fill(t.ret.banner, { n: r.gain }), `ret:${r.gain}`);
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
    if (d.branchGo) {
      // #227 후보 D: 목표 칸의 갈래 안내 → 연구 칸 맨 위 갈래 카드로 내려가 첫 선택 버튼에 초점을 준다
      el.labBox.scrollIntoView({ block: 'start' });
      el.branch.querySelector(`[data-branch="${d.branchGo}"]`)?.focus({ preventScroll: true });
      flash(el.branch.firstElementChild, 'spot', 1600);
      return;
    }
    if (d.amount) {
      amount = d.amount === 'max' ? 'max' : Number(d.amount);
      for (const b of root.querySelectorAll('[data-amount]')) b.setAttribute('aria-pressed', String(b.dataset.amount === d.amount));
      renderLists(true);
      return;
    }
    if (d.goalBuy) {
      // 목표 카드에서는 수량 칩(×10/Max)과 상관없이 1대만 산다. 목표 값이 1대 값이라서다
      const r = buyProducer(state, d.goalBuy, 1);
      if (!r.ok) return;
      track('first-gear');
      sfx.play('buy');
      launch(d.goalBuy);
      refresh();
      return;
    }
    if (d.buy) {
      const r = buyProducer(state, d.buy, amount);
      if (!r.ok) return;
      track('first-gear');
      sfx.play('buy');
      launch(d.buy);
      if (r.milestone) say('milestone', { name: t.producers[d.buy], n: r.milestoneAt });
      refresh();
      const bought = el.gear.querySelector(`[data-buy="${d.buy}"]`);
      flash(bought, r.milestone ? 'milestone' : 'bought');
      juice.burst(bought, r.milestone ? 12 : 6);
      return;
    }
    if ('hull' in d) {
      const r = buyHull(state);
      if (!r.ok) return;
      sfx.play(r.demoEnd || r.ending ? 'end' : r.newZone ? 'zone' : 'buy');
      say('hull', { d: r.depth }, `hull:${r.depth}`);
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
      banner(r.newZone ? `${fill(t.banner, { d: r.depth })} · ${t.zones[r.newZone]}` : fill(t.banner, { d: r.depth }), `hull:${r.depth}`);
      refresh();
      flash(el.sea, r.newZone ? 'zone-hit' : 'dive', r.newZone ? 700 : 900);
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
      el.code.value = '';
      replaceState(state, r.state);
      saveToStorage(storage, state, wallClock());
      el.overlay.hidden = true;
      document.documentElement.classList.remove('modal-open');
      refresh(true);
      if (state.demoEnded) showEnd();
      else if (state.ending && !state.ending.seen) showEnding();
      saveMessage(t.save.loaded, false);
    }
  });

  el.code.addEventListener('input', () => saveMessage('', false));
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
      applyMute();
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
    if (portalSdk && !happyDone) { happyDone = true; happytime(portalSdk); }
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

  // 귀환 창의 설계도 한 줄: 첫 관문은 늘, 다음 관문은 지금 그 관문에 막혔을 때만 (#245)
  function retNeedHint() {
    const need = neededBlueprint();
    if (!need) return '';
    if (need.first) return `<p class="ret-hint">${t.ret.blueprint}</p>`;
    if (hullOffer(state).reason !== 'blueprint') return '';
    return `<p class="ret-hint">${fill(t.ret.needBlueprint, { name: t.blueprints[need.id].name, d: need.aboveDepth.toLocaleString(t.locale) })}</p>`;
  }

  // 귀환 확인: 진행이 처음으로 돌아가니 한 번 더 묻는다
  let returnFocus = null;
  function openReturn() {
    const r = returnOffer(state);
    returnFocus = document.activeElement;
    el.overlay.innerHTML = `<div class="end-card" role="dialog" aria-modal="true" aria-labelledby="ret-title">
      <h2 id="ret-title">${t.ret.confirmTitle}</h2>
      <p>${fill(t.ret.gain, { n: r.gain, p: Math.round(recordsBonusGain(state.records, r.gain, SEA) * 100) })}</p>
      <p class="ret-hint">${t.ret.hint}</p>
      ${retNeedHint()}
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
    if (adPaused || e.code !== 'Space' || !el.overlay.hidden || signalView(state)?.phase == null) return;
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
  // 정식판 한 파일은 깊은 구역 그림·곡을 뒤쪽 스크립트에서 늦게 채워요(scripts/build-full.mjs).
  // 채워지면 바다 배경을 다시 깔아요. 이미 화면에 있는 그림은 그 스크립트가 바꿔 끼워요
  globalThis.__trenchLateReady = () => {
    el.sea.dataset.zone = '';
    codexKey = '';
    refresh(true);
  };
  globalThis.document?.addEventListener('visibilitychange', () => {
    const hidden = document.visibilityState === 'hidden';
    bgm.setHidden(hidden);
    // 광고 중에는 모바일 전체화면처럼 문서가 숨겨졌다 돌아와도 자리 비운 수입을 주지 않는다
    if (adPaused) {
      hiddenAt = null;
      last = now();
      return;
    }
    if (hidden) {
      hiddenAt = wallClock();
      persist();
      return;
    }
    // 다시 보이면, 안 보이던 동안은 자리를 비운 것으로 쳐서 계산한다
    last = now();
    if (hiddenAt !== null) {
      const r = applyOfflineAndSave(storage, state, hiddenAt, wallClock());
      hiddenAt = null;
      if (r.credits > 0) {
        awayNotice(r);
        refresh();
      }
    }
  });

  function frame() {
    if (!running) return;
    const current = now();
    // 광고 중에는 시간을 흘리지 않는다: tickSea·자동 저장을 건너뛰고 밀린 dt도 몰아 넣지 않는다
    if (adPaused) {
      last = current;
      requestAnimationFrame(frame);
      return;
    }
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

  function setAdBusy(value) {
    adBusy = Boolean(value);
    if (adBusy) el.adBtn.setAttribute('aria-busy', 'true');
    else el.adBtn.removeAttribute('aria-busy');
    renderAd();
  }

  // 버튼은 SDK가 있고 광고를 띄울 수 있을 때만 보인다(숨김 상태에서는 자리도 차지하지 않음).
  // 광고 중(adBusy)과 생산 강화가 이미 돌고 있을 때(같은 boostMs에 Math.max라 이득이 없음)는 비활성
  function renderAd() {
    if (el.adBtn.hidden) return;
    const disabled = adBusy || state.boostMs > 0;
    if (el.adBtn.disabled !== disabled) el.adBtn.disabled = disabled;
  }

  function showAdNote(text) {
    if (!el.adNote) return;
    el.adNote.textContent = text;
    clearTimeout(adNoteTimer);
    adNoteTimer = setTimeout(() => { el.adNote.textContent = ''; }, 5000);
  }

  // 보상형 광고 버튼: SDK가 없거나 init이 실패하면 버튼은 완전히 숨긴다(공간도 남기지 않음).
  // 데모에는 SDK를 넣지 않고, CrazyGames 정식 공개 묶음에서만 켠다.
  // CrazyGames SDK 기본 연결(시험 공개용): 게임이 뜨면 gameplayStart, 사이트 음소거 따르기, 엔딩 축하.
  // SDK 스크립트는 CrazyGames 묶음에만 들어가므로(scripts/build-crazygames.mjs) 다른 곳에서는 아무 일도 없다.
  function setupAds() {
    if (demo) return;
    initCrazyGamesSdk(globalThis).then((sdk) => {
      if (!sdk) return;
      portalSdk = sdk;
      gameplayStart(sdk);
      portalMuted = watchSdkMute(sdk, (m) => { portalMuted = m; applyMute(); });
      applyMute();
      if (state.ending && el.overlay.querySelector('[data-ending]') && !happyDone) { happyDone = true; happytime(sdk); }
      // 브라우저 검사는 정식 공개 때 켤 버튼을 미리 보려고 __TRENCH_FORCE_ADS__를 켠다
      if (!REWARDED_ADS_ON && !globalThis.__TRENCH_FORCE_ADS__) return;
      const ads = createRewardedAds({
        enabled: true,
        sdk,
        onReward: () => {
          const r = grantRewardBoost(state);
          if (r.ok) persist();
        },
        onAdStart: () => {
          persist();
          adPaused = true;
          adMuted = true;
          applyMute();
          setAdBusy(true);
          gameplayStop(sdk);
        },
        onAdEnd: (result) => {
          const wasPaused = adPaused;
          adPaused = false;
          adMuted = false;
          applyMute();
          if (wasPaused) gameplayStart(sdk);
          last = now();
          setAdBusy(false);
          if (!result?.ok) showAdNote(t.ad.fail);
          refresh();
        },
      });
      if (!ads.available()) return;
      rewardedAds = ads;
      el.adBtn.hidden = false;
      renderAd();
    }).catch(() => { /* SDK 초기화 실패: 버튼 없이 게임만 돈다 */ });
  }

  // 이어 하는 게임이면 시작 대사는 건너뛴다
  if (!continuing) say('start');
  track('demo-start');
  awayNotice(away);
  setupAds();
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
    music: bgm,
    save: persist,
    stop: () => { running = false; },
    setAmount: (a) => { amount = a; renderLists(true); },
    get adPaused() { return adPaused; },
    get adMuted() { return adMuted; },
    get adsReady() { return Boolean(rewardedAds); },
    get portalMuted() { return portalMuted; },
  };
}
