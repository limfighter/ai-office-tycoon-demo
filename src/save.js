// 세이브를 코드 문자열로 내보내고 불러온다. 데모판 → 정식판 이어하기와 브라우저 자동 저장이 같은 형식을 쓴다.
// 형식: AOT<버전>.<base64url(JSON)>.<체크섬>  (base64url에 '-'가 들어가므로 구분은 '.')
import { BALANCE } from './balance.js';
import { CHARACTER_IDS, UPGRADE_KINDS } from './game.js';

export const SAVE_VERSION = 1;
export const STORAGE_KEY = 'ai-office-tycoon.save';
const PREFIX = `AOT${SAVE_VERSION}`;
// 예전 저장 코드의 캐릭터 id → 지금 id
const OLD_CHARACTER_IDS = Object.freeze({ byul: 'ponder', lema: 'stride', duet: 'tinker' });

// 32비트 FNV-1a. 코드 일부가 깨졌는지 알아보는 용도 (보안용 아님)
function checksum(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

const toB64Url = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64Url = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

export function exportSave(state) {
  const json = JSON.stringify(state);
  return `${PREFIX}.${toB64Url(json)}.${checksum(json)}`;
}

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
const isInt = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

function validJob(j, balance) {
  return j && isInt(j.id, 1, Number.MAX_SAFE_INTEGER) && balance.jobTypes[j.type]
    && isInt(j.variant, 0, balance.jobVariants - 1) && isNum(j.reward) && j.reward >= 0
    && (j.big === undefined || j.big === true)
    && (j.waitedMs === undefined || (isNum(j.waitedMs) && j.waitedMs >= 0))
    && (j.late === undefined || j.late === true);
}

// 불러온 상태가 지금 게임 규칙에 맞는지 하나하나 본다
export function validateState(s, balance = BALANCE) {
  if (!s || typeof s !== 'object') return false;
  for (const k of ['money', 'timeMs', 'spawnTimerMs']) if (!isNum(s[k]) || s[k] < 0) return false;
  if (!isInt(s.nextJobId, 1, Number.MAX_SAFE_INTEGER) || !isInt(s.rngState, 0, 0xffffffff)) return false;
  if (!Array.isArray(s.queue) || s.queue.length > balance.maxQueue || !s.queue.every((j) => validJob(j, balance))) return false;
  if (!s.stats || !['jobsDone', 'earned', 'spent'].every((k) => isNum(s.stats[k]) && s.stats[k] >= 0)) return false;
  if (!s.unlocks || typeof s.unlocks.bigJobs !== 'boolean') return false;
  if (!s.auto || typeof s.auto.owned !== 'boolean' || typeof s.auto.on !== 'boolean' || (s.auto.on && !s.auto.owned)) return false;
  if (typeof s.demo !== 'boolean' || typeof s.demoEnded !== 'boolean') return false;
  if (!s.characters || Object.keys(s.characters).sort().join() !== [...CHARACTER_IDS].sort().join()) return false;
  for (const id of CHARACTER_IDS) {
    const ch = s.characters[id];
    if (!ch?.levels || !Array.isArray(ch.work)) return false;
    for (const kind of UPGRADE_KINDS) if (!isInt(ch.levels[kind], 0, balance.upgrades[kind].maxLevel)) return false;
    if (ch.work.length > 1 + ch.levels.slots) return false;
    for (const w of ch.work) {
      if (!validJob(w.job, balance) || !isNum(w.totalMs) || w.totalMs <= 0 || !isNum(w.remainingMs)) return false;
    }
  }
  return true;
}

// 코드를 읽어 상태를 돌려준다. 문제가 있으면 이유와 함께 거절하고 아무것도 바꾸지 않는다.
// demo: 지금 실행 중인 에디션. 데모에서 끝난 세이브를 정식판에서 불러오면 그대로 이어진다.
export function importSave(code, { demo = false, balance = BALANCE } = {}) {
  const parts = String(code ?? '').replace(/\s+/g, '').split('.');
  if (parts.length !== 3 || !/^AOT\d+$/.test(parts[0])) return { ok: false, reason: 'format' };
  if (parts[0] !== PREFIX) return { ok: false, reason: 'version' };
  let json;
  try {
    json = fromB64Url(parts[1]);
  } catch {
    return { ok: false, reason: 'format' };
  }
  if (checksum(json) !== parts[2]) return { ok: false, reason: 'checksum' };
  let state;
  try {
    state = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'format' };
  }
  // 자동 배정(#8) 전에 만든 코드에는 auto가 없다: 안 산 상태로 채운다
  if (state && typeof state === 'object' && state.auto === undefined) state.auto = { owned: false, on: false };
  // 캐릭터 이름을 바꾸기(#21) 전에 만든 코드는 예전 id를 쓴다: 새 id로 옮긴다
  if (state?.characters && typeof state.characters === 'object') {
    for (const [from, to] of Object.entries(OLD_CHARACTER_IDS)) {
      if (from in state.characters && !(to in state.characters)) {
        state.characters[to] = state.characters[from];
        delete state.characters[from];
      }
    }
  }
  if (!validateState(state, balance)) return { ok: false, reason: 'shape' };
  state.demo = demo;
  // 정식판에서는 데모 끝을 지나 그대로 이어지고, 데모판에서는 더 큰 일을 연 세이브가 곧 데모 끝이다
  state.demoEnded = demo && state.unlocks.bigJobs;
  return { ok: true, state };
}

// 지금 상태를 다른 상태로 통째로 바꾼다 (화면이 들고 있는 참조는 그대로 둔다)
export function replaceState(target, source) {
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, structuredClone(source));
  return target;
}

export function saveToStorage(storage, state) {
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, exportSave(state));
    return true;
  } catch {
    return false;
  }
}

export function loadFromStorage(storage, opts) {
  try {
    const code = storage?.getItem(STORAGE_KEY);
    if (!code) return null;
    const r = importSave(code, opts);
    return r.ok ? r.state : null;
  } catch {
    return null;
  }
}

export function clearStorage(storage) {
  try {
    storage?.removeItem(STORAGE_KEY);
  } catch {
    // 저장소를 못 쓰는 브라우저면 지울 것도 없다
  }
}
