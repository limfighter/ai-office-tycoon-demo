// 세이브를 코드 문자열로 내보내고 불러온다. 데모판 → 정식판 이어하기와 브라우저 자동 저장이 같은 형식을 쓴다.
// 형식: SEA<버전>.<base64url(JSON)>.<체크섬>  (base64url에 '-'가 들어가므로 구분은 '.')
// 옛 사무실 판(AOT1) 코드는 규칙이 달라 받지 않는다.
import { SEA } from './balance.js';
import { BLUEPRINT_IDS, BRANCH_ZONES, CREATURE_IDS, PRODUCER_IDS, RESEARCH_IDS } from './sea.js';

export const SAVE_VERSION = 1;
export const STORAGE_KEY = 'ai-office-tycoon.sea';
const PREFIX = `SEA${SAVE_VERSION}`;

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
const isIdList = (list, allowed) => Array.isArray(list) && new Set(list).size === list.length && list.every((x) => allowed.includes(x));

// 불러온 상태가 지금 게임 규칙에 맞는지 하나하나 본다
export function validateState(s, b = SEA) {
  if (!s || typeof s !== 'object' || s.kind !== 'sea') return false;
  for (const k of ['timeMs', 'credits', 'runEarned', 'totalEarned', 'boostMs']) if (!isNum(s[k]) || s[k] < 0) return false;
  if (!isInt(s.taps, 0, Number.MAX_SAFE_INTEGER) || !isInt(s.rngState, 0, 0xffffffff)) return false;
  if (!s.owned || Object.keys(s.owned).sort().join() !== [...PRODUCER_IDS].sort().join()) return false;
  if (!PRODUCER_IDS.every((id) => isInt(s.owned[id], 0, 1e6))) return false;
  if (!isInt(s.hull, 0, b.hull.length - 1)) return false;
  if (!isIdList(s.research, RESEARCH_IDS)) return false;
  if (!s.branches || typeof s.branches !== 'object') return false;
  for (const [zone, pick] of Object.entries(s.branches)) {
    if (!BRANCH_ZONES.includes(zone) || !(pick in b.branches[zone].options)) return false;
  }
  if (!isNum(s.records) || s.records < 0 || !isInt(s.returns, 0, 1e6)) return false;
  if (!isIdList(s.blueprints, BLUEPRINT_IDS)) return false;
  if (!isIdList(s.codex, CREATURE_IDS)) return false;
  if (s.nextCreatureMs !== undefined && (!isNum(s.nextCreatureMs) || s.nextCreatureMs < 0)) return false;
  if (s.creature != null && (!CREATURE_IDS.includes(s.creature.id) || !isNum(s.creature.untilMs))) return false;
  if (typeof s.demo !== 'boolean' || typeof s.demoEnded !== 'boolean') return false;
  if (s.savedAt !== undefined && !isNum(s.savedAt)) return false;
  return true;
}

// 코드를 읽어 상태를 돌려준다. 문제가 있으면 이유와 함께 거절하고 아무것도 바꾸지 않는다.
// demo: 지금 실행 중인 에디션
export function importSave(code, { demo = false, b = SEA } = {}) {
  const parts = String(code ?? '').replace(/\s+/g, '').split('.');
  if (parts.length !== 3 || !/^(SEA|AOT)\d+$/.test(parts[0])) return { ok: false, reason: 'format' };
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
  if (!validateState(state, b)) return { ok: false, reason: 'shape' };
  // 데모에서 끝난 세이브를 정식판에서 불러오면 그대로 이어진다
  if (state.demo && !demo) state.demoEnded = false;
  state.demo = demo;
  return { ok: true, state };
}

// 지금 상태를 다른 상태로 통째로 바꾼다 (화면이 들고 있는 참조는 그대로 둔다)
export function replaceState(target, source) {
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, structuredClone(source));
  return target;
}

export function saveToStorage(storage, state, now = Date.now()) {
  if (!storage) return false;
  try {
    state.savedAt = now;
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
