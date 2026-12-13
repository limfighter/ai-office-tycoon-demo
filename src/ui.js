// 브라우저 화면. 규칙은 game.js에 있고 여기서는 보여 주고 누른 것만 전한다.
import { BALANCE } from './balance.js';
import {
  CHARACTER_IDS, UPGRADE_KINDS, assignJob, autoAssignOffer, bigJobProgress, buyAutoAssign, buyUpgrade, createGame, isFull,
  isSpecialty, payoutOf, progressOf, setAutoAssign, timeLeftMs, slotsOf, tick, upgradeOffer, workDuration,
} from './game.js';
import { clearStorage, exportSave, importSave, loadFromStorage, replaceState, saveToStorage } from './save.js';
import { DEFAULT_LANG, LANG_KEY, STRINGS } from './strings.js';
import { spriteSvg } from './sprites.js';
import { frameStep } from './clock.js';
import { VIEW_OPTIONS, applyView, readView, saveView } from './view.js';

const secs = (ms) => (Math.round(ms / 100) / 10).toString();

const fmtTime = (ms) => {
  const m = Math.floor(ms / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(sec).padStart(2, '0')}`;
};

const defaultStorage = () => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

export function mount(root, {
  seed = Date.now(), demo = false, lang = DEFAULT_LANG, now = () => performance.now(),
  storage = defaultStorage(), autosaveMs = 5000,
} = {}) {
  const t = STRINGS[lang] ?? STRINGS[DEFAULT_LANG];
  const fmtMoney = (n) => `${t.currency}${Math.round(n).toLocaleString(t.locale)}`;
  const view = readView(storage);
  if (globalThis.document) {
    document.documentElement.lang = lang;
    document.title = t.title;
    applyView(document.documentElement, view);
  }
  // 이 브라우저에 저장된 게임이 있으면 이어서 한다
  const state = loadFromStorage(storage, { demo }) ?? createGame({ seed, demo });

  root.innerHTML = `
    <header class="top">
      <h1>${t.title}</h1>
      <button type="button" class="lang" data-lang-switch aria-label="${t.switchLangLabel}">${t.switchLang}</button>
      <div class="stats">
        <div><span class="label">${t.money}</span><strong data-money></strong></div>
        <div><span class="label">${t.jobsDone}</span><strong data-done></strong></div>
      </div>
    </header>
    <section class="office" aria-label="${t.officeLabel}">
      <div class="wall" aria-hidden="true"><span class="window"></span><span class="board-sign"></span><span class="clock"></span><span class="plant"></span></div>
      <div class="crew">
      ${CHARACTER_IDS.map((id) => `
        <article class="desk desk-${id}" data-char="${id}">
          <div class="bubble">
            <p class="doing" data-doing>${t.idle}</p>
            <div class="bar"><div class="fill" data-fill></div></div>
          </div>
          <div class="actor" aria-hidden="true">${spriteSvg(id)}</div>
          <div class="laptop" aria-hidden="true"><span></span></div>
          <div class="tabletop">
            <h2>${t.characters[id].name} <span class="load" data-load></span></h2>
            <p class="role">${t.characters[id].role}</p>
          </div>
          <div class="fx" data-fx aria-hidden="true"></div>
        </article>`).join('')}
      </div>
    </section>
    <div class="columns">
      <section class="queue">
        <h2>${t.queueTitle} <span class="count" data-count></span></h2>
        <ul data-queue></ul>
      </section>
      <section class="shop">
        <h2>${t.shopTitle}</h2>
        <p class="hint">${t.shopHint}</p>
        <div class="goal" data-goal></div>
        <div class="auto desk-ponder" data-auto></div>
        <div data-shop></div>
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
        </details>
      </section>
    </div>
    <nav class="dock" aria-label="${t.dockLabel}">
      <span class="dock-money" aria-hidden="true" data-dock-money></span>
      <button type="button" data-jump="queue">${t.dockOrders} <span data-dock-count></span></button>
      <button type="button" data-jump="shop">${t.dockShop} <span class="ready" data-dock-ready></span></button>
    </nav>
    <div class="toast" data-toast role="status" aria-live="polite"></div>
    <div class="overlay" data-overlay hidden></div>`;

  const el = {
    money: root.querySelector('[data-money]'),
    done: root.querySelector('[data-done]'),
    count: root.querySelector('[data-count]'),
    queue: root.querySelector('[data-queue]'),
    shop: root.querySelector('[data-shop]'),
    goal: root.querySelector('[data-goal]'),
    auto: root.querySelector('[data-auto]'),
    toast: root.querySelector('[data-toast]'),
    dockMoney: root.querySelector('[data-dock-money]'),
    dockCount: root.querySelector('[data-dock-count]'),
    dockReady: root.querySelector('[data-dock-ready]'),
    queueBox: root.querySelector('.queue'),
    shopBox: root.querySelector('.shop'),
    overlay: root.querySelector('[data-overlay]'),
    code: root.querySelector('[data-code]'),
    saveMsg: root.querySelector('[data-save-msg]'),
    desks: Object.fromEntries(CHARACTER_IDS.map((id) => {
      const d = root.querySelector(`[data-char="${id}"]`);
      return [id, {
        root: d,
        doing: d.querySelector('[data-doing]'),
        fill: d.querySelector('[data-fill]'),
        load: d.querySelector('[data-load]'),
        fx: d.querySelector('[data-fx]'),
      }];
    })),
  };

  const jobName = (job) => t.jobs[job.type][job.variant];
  // 처음 보는 지시만 게시판에 붙는 움직임을 준다 (불러온 게임의 지시는 이미 붙어 있던 것으로 친다)
  const seenJobs = new Set(state.queue.map((j) => j.id));

  function renderQueue() {
    el.count.textContent = `${state.queue.length}/${BALANCE.maxQueue}`;
    el.dockCount.textContent = state.queue.length ? `${state.queue.length}` : '';
    if (state.queue.length === 0) {
      el.queue.innerHTML = `<li class="empty">${t.queueEmpty}</li>`;
      lateKey = '';
      return;
    }
    el.queue.innerHTML = state.queue.map((job) => {
      const late = timeLeftMs(job) < 0;
      const fresh = !seenJobs.has(job.id);
      seenJobs.add(job.id);
      return `
      <li class="job job-${job.type}${job.big ? ' big' : ''}${late ? ' late' : ''}${fresh ? ' new' : ''}">
        <div class="job-head">
          <span class="tag">${t.jobTypes[job.type]}</span>${job.big ? `<span class="tag tag-big">${t.bigJob}</span>` : ''}
          <span class="job-name">${jobName(job)}</span>
          <span class="reward">${late ? `<s>${fmtMoney(job.reward)}</s> ` : `${t.reward} `}${fmtMoney(payoutOf(job))}</span>
        </div>
        <div class="${dueClass(job)}" data-due="${job.id}" title="${late ? t.lateHint : ''}">${dueText(job)}</div>
        <div class="assign">
          ${CHARACTER_IDS.map((id) => {
            const ch = state.characters[id];
            const best = isSpecialty(job, id);
            return `<button type="button" data-job="${job.id}" data-to="${id}" class="${best ? 'best' : ''}" ${isFull(ch) ? 'disabled' : ''}>
              ${t.characters[id].name}${best ? ` <em>${t.best}</em>` : ''}<small>${secs(workDuration(job, id, ch.levels))}${t.seconds}</small>
            </button>`;
          }).join('')}
        </div>
      </li>`;
    }).join('');
    lateKey = lateIds();
  }

  function dueText(job) {
    const left = timeLeftMs(job);
    return left < 0 ? `${t.late} · ${t.lateHint}` : `${t.due} ${Math.ceil(left / 1000)}${t.seconds}`;
  }

  // 남은 시간이 얼마 없으면 눈에 띄게 (늦기 전에 시선을 잡는다)
  const SOON_MS = 10_000;
  function dueClass(job) {
    const left = timeLeftMs(job);
    return `due${left >= 0 && left <= SOON_MS ? ' soon' : ''}`;
  }

  // 기한이 지난 지시가 바뀌면 카드를 다시 그리고, 아니면 남은 초만 고친다
  let lateKey = '';
  const lateIds = () => state.queue.filter((j) => timeLeftMs(j) < 0).map((j) => j.id).join();
  function renderDue() {
    if (lateIds() !== lateKey) {
      renderQueue();
      return;
    }
    for (const job of state.queue) {
      const node = el.queue.querySelector(`[data-due="${job.id}"]`);
      if (!node) continue;
      node.textContent = dueText(job);
      node.className = dueClass(job);
    }
  }

  function offerText(kind, offer) {
    if (kind === 'speed') return `${secs(offer.before)}${t.seconds} → ${secs(offer.after)}${t.seconds}`;
    return `${offer.before}${t.slotsUnit} → ${offer.after}${t.slotsUnit}`;
  }

  // 돈이 바뀌면 살 수 있는 버튼이 바뀌므로 돈·단계가 바뀔 때만 다시 그린다
  let shopKey = '';
  function renderShop() {
    const offers = CHARACTER_IDS.map((id) => UPGRADE_KINDS.map((kind) => upgradeOffer(state, id, kind)));
    const auto = autoAssignOffer(state);
    const key = JSON.stringify([offers.map((row) => row.map((o) => [o.ok, o.level, o.cost])), auto.ok, state.auto, state.demoEnded]);
    if (key === shopKey) return;
    shopKey = key;
    const ready = offers.flat().filter((o) => o.ok).length + (!state.auto.owned && auto.ok ? 1 : 0);
    el.dockReady.textContent = ready ? `${ready}${t.dockReady}` : '';
    const goal = bigJobProgress(state);
    el.goal.innerHTML = goal.unlocked ? '' : `
      <div class="goal-head"><span>${t.bigJobProgress}</span><strong>${goal.have}/${goal.need}</strong></div>
      <div class="bar"><div class="fill" style="width:${((goal.have / goal.need) * 100).toFixed(1)}%"></div></div>`;
    const a = t.auto;
    el.auto.innerHTML = `
      <div class="auto-text"><strong><span class="dot" aria-hidden="true"></span>${a.title}</strong><small>${a.hint}</small></div>
      ${state.auto.owned
    ? `<button type="button" class="up auto-toggle${state.auto.on ? ' on' : ''}" data-auto-toggle aria-pressed="${state.auto.on}" ${state.demoEnded ? 'disabled' : ''}>${state.auto.on ? a.on : a.off}</button>`
    : `<button type="button" class="up" data-auto-buy ${auto.ok ? '' : 'disabled'}>${a.buy}<strong>${fmtMoney(auto.cost)}</strong></button>`}`;
    el.shop.innerHTML = CHARACTER_IDS.map((id, i) => `
      <div class="shop-row desk-${id}">
        <span class="shop-who"><span class="dot" aria-hidden="true"></span>${t.characters[id].name}</span>
        ${UPGRADE_KINDS.map((kind, k) => {
          const o = offers[i][k];
          if (o.reason === 'max') {
            return `<button type="button" class="up" disabled>${t.upgrades[kind]}<small>${t.maxed}</small></button>`;
          }
          return `<button type="button" class="up" data-buy="${kind}" data-char="${id}" ${o.ok ? '' : 'disabled'}>
            ${t.upgrades[kind]} <span class="lv">${t.level} ${o.level}/${o.maxLevel}</span>
            <small>${offerText(kind, o)}</small>
            <strong>${fmtMoney(o.cost)}</strong>
          </button>`;
        }).join('')}
      </div>`).join('');
  }

  function renderCrew() {
    for (const id of CHARACTER_IDS) {
      const ch = state.characters[id];
      const d = el.desks[id];
      d.root.classList.toggle('working', ch.work.length > 0);
      d.doing.textContent = ch.work.length ? jobName(ch.work[0].job) + (ch.work.length > 1 ? ` +${ch.work.length - 1}` : '') : t.idle;
      d.load.textContent = slotsOf(ch) > 1 ? `${ch.work.length}/${slotsOf(ch)}` : '';
      d.fill.style.width = `${(progressOf(ch) * 100).toFixed(1)}%`;
    }
    el.money.textContent = fmtMoney(state.money);
    el.dockMoney.textContent = el.money.textContent;
    el.done.textContent = state.stats.jobsDone;
  }

  function refresh() {
    renderQueue();
    renderShop();
    renderCrew();
  }

  root.addEventListener('click', (e) => {
    const jump = e.target.closest('button[data-jump]');
    if (jump) {
      const box = jump.dataset.jump === 'shop' ? el.shopBox : el.queueBox;
      box.scrollIntoView({ block: 'start' });
      return;
    }
    const assign = e.target.closest('button[data-job]');
    if (assign) {
      if (assignJob(state, Number(assign.dataset.job), assign.dataset.to).ok) refresh();
      return;
    }
    const buy = e.target.closest('button[data-buy]');
    if (buy) {
      const r = buyUpgrade(state, buy.dataset.char, buy.dataset.buy);
      if (!r.ok) return;
      levelUp(buy.dataset.char);
      refresh();
      if (r.demoEnded) {
        persist();
        showDemoEnd();
      } else if (r.unlocked === 'bigJobs') toast(t.bigJobUnlocked);
      return;
    }
    if (e.target.closest('[data-auto-buy]')) {
      if (buyAutoAssign(state).ok) {
        levelUp('ponder');
        refresh();
        toast(t.auto.bought);
      }
      return;
    }
    if (e.target.closest('[data-auto-toggle]')) {
      if (setAutoAssign(state, !state.auto.on).ok) refresh();
      return;
    }
    if (e.target.closest('[data-lang-switch]')) {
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
    if (e.target.closest('[data-restart]')) {
      running = false;
      clearStorage(storage);
      location.reload();
      return;
    }
    if (e.target.closest('[data-end-copy]')) {
      const box = el.overlay.querySelector('[data-end-code]');
      box.select();
      copyText(box.value).then((ok) => {
        el.overlay.querySelector('[data-end-msg]').textContent = ok ? t.save.copied : '';
      });
      return;
    }
    if (e.target.closest('[data-save-make]')) {
      el.code.value = exportSave(state);
      el.code.select();
      copyText(el.code.value).then((ok) => saveMessage(ok ? t.save.copied : '', false));
      return;
    }
    if (e.target.closest('[data-save-load]')) {
      const r = importSave(el.code.value, { demo });
      if (!r.ok) {
        saveMessage(t.save.errors[r.reason], true);
        return;
      }
      replaceState(state, r.state);
      shopKey = '';
      saveToStorage(storage, state);
      el.overlay.hidden = true;
      refresh();
      saveMessage(t.save.loaded, false);
      if (state.demoEnded) showDemoEnd();
    }
  });

  root.addEventListener('change', (e) => {
    const box = e.target.closest('input[data-view]');
    if (!box) return;
    view[box.dataset.view] = box.checked;
    saveView(storage, view);
    if (globalThis.document) applyView(document.documentElement, view);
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

  function toast(text) {
    el.toast.textContent = text;
    el.toast.classList.add('show');
    setTimeout(() => el.toast.classList.remove('show'), 3500);
  }

  function showDemoEnd() {
    const d = t.demoEnd;
    el.overlay.innerHTML = `
      <div class="end-card" role="dialog" aria-modal="true" aria-labelledby="end-title">
        <h2 id="end-title">${d.title}</h2>
        <p>${d.body}</p>
        <dl>
          <div><dt>${d.time}</dt><dd>${fmtTime(state.timeMs)}</dd></div>
          <div><dt>${d.jobs}</dt><dd>${state.stats.jobsDone}</dd></div>
          <div><dt>${d.earned}</dt><dd>${fmtMoney(state.stats.earned)}</dd></div>
        </dl>
        <label class="end-code">${d.codeLabel}
          <textarea readonly rows="3" spellcheck="false" data-end-code>${exportSave(state)}</textarea>
        </label>
        <button type="button" class="secondary" data-end-copy>${t.save.copy}</button>
        <p class="save-msg" data-end-msg role="status" aria-live="polite"></p>
        <button type="button" data-restart>${d.again}</button>
      </div>`;
    el.overlay.hidden = false;
    // 끝 화면은 맨 위에서 보이고, 뒤 화면은 굴러가지 않게 막는다
    globalThis.scrollTo?.(0, 0);
    globalThis.document?.documentElement.classList.add('modal-open');
    el.overlay.querySelector('[data-restart]').focus({ preventScroll: true });
  }

  let last = now();
  let running = true;
  let sinceSave = 0;
  const persist = () => {
    if (running) saveToStorage(storage, state);
  };
  globalThis.addEventListener?.('pagehide', persist);
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') persist();
    // 다시 보일 때는 안 보이던 동안의 시간을 건너뛴다
    else last = now();
  });
  function frame() {
    if (!running) return;
    const current = now();
    const dt = frameStep(last, current);
    last = current;
    const events = tick(state, dt);
    sinceSave += dt;
    if (sinceSave >= autosaveMs) {
      sinceSave = 0;
      persist();
    }
    if (events.length) renderQueue();
    else renderDue();
    for (const ev of events) if (ev.type === 'completed') paid(ev.charId, payoutOf(ev.job));
    renderShop();
    renderCrew();
    requestAnimationFrame(frame);
  }

  // 효과용 class를 잠깐 붙였다 뗀다. 떼지 않으면 쉬는 동작과 일하는 동작이 다시 돌지 않는다.
  const flashTimers = new WeakMap();
  function flash(node, cls) {
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
    const timers = flashTimers.get(node) || {};
    clearTimeout(timers[cls]);
    timers[cls] = setTimeout(() => node.classList.remove(cls), 900);
    flashTimers.set(node, timers);
  }

  // 책상 위로 글자가 튀어 올랐다가 사라진다. 움직임 줄이기에서는 제자리에 잠깐 보였다 사라진다.
  function pop(id, text, kind) {
    const fx = el.desks[id].fx;
    const node = document.createElement('span');
    node.className = `pop pop-${kind}`;
    node.textContent = text;
    fx.append(node);
    if (kind === 'money') {
      for (let i = 0; i < 3; i++) {
        const coin = document.createElement('span');
        coin.className = 'coin';
        coin.style.setProperty('--dx', `${(i - 1) * 18}px`);
        coin.style.animationDelay = `${i * 60}ms`;
        fx.append(coin);
        setTimeout(() => coin.remove(), 1100);
      }
    }
    setTimeout(() => node.remove(), 1300);
  }

  function paid(id, amount) {
    flash(el.desks[id].root, 'paid');
    pop(id, `+${fmtMoney(amount)}`, 'money');
    flash(el.money.parentElement, 'bump');
  }

  function levelUp(id) {
    flash(el.desks[id].root, 'leveled');
    pop(id, t.levelUp, 'level');
  }

  refresh();
  if (state.demoEnded) showDemoEnd();
  requestAnimationFrame(frame);
  return { state, refresh, showDemoEnd, save: persist, stop: () => { running = false; } };
}
