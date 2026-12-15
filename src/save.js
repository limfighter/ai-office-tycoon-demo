// 세이브를 코드 문자열로 내보내고 불러온다. 데모판 → 정식판 이어하기와 브라우저 자동 저장이 같은 형식을 쓴다.
// 형식: SEA<버전>.<base64url(JSON)>.<체크섬>  (base64url에 '-'가 들어가므로 구분은 '.')
// 옛 사무실 판(AOT1) 코드는 규칙이 달라 받지 않는다.
import { SEA } from './balance.js';
import { CREW_IDS, CREW_POSTS, fullFields } from './sea.js';

export const SAVE_VERSION = 1;
export const STORAGE_KEY = 'ai-office-tycoon.sea';
// 본 슬롯이 깨져도 직전 저장이 남도록 백업 슬롯을 하나 더 둔다
export const STORAGE_BACKUP_KEY = `${STORAGE_KEY}.backup`;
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
// 정식판 칸(crew, outpost, signal, ending)이 없던 예전 저장에 기본값을 채운다. 있는 칸은 건드리지 않는다.
export function migrateState(s) {
  if (!s || typeof s !== 'object') return s;
  for (const [k, v] of Object.entries(fullFields())) if (s[k] === undefined) s[k] = v;
  return s;
}

function validFullFields(s, producerIds) {
  if (!s.crew || typeof s.crew !== 'object' || Object.keys(s.crew).sort().join() !== [...CREW_IDS].sort().join()) return false;
  for (const c of Object.values(s.crew)) {
    if (!c || typeof c !== 'object' || !(c.post === null || CREW_POSTS.includes(c.post)) || !isNum(c.readyMs) || c.readyMs < 0) return false;
    if (c.target !== undefined && c.target !== null && !producerIds.includes(c.target)) return false;
  }
  const o = s.outpost;
  if (!o || typeof o.open !== 'boolean' || !['surface', 'outpost'].includes(o.startAt)) return false;
  if (o.run !== undefined && !['surface', 'outpost'].includes(o.run)) return false;
  if (!o.open && (o.startAt === 'outpost' || o.run === 'outpost')) return false;
  const g = s.signal;
  if (!g || !isInt(g.fragments, 0, 1000) || !isNum(g.auto) || g.auto < 0 || g.auto > 1 || !(g.nextMs === null || (isNum(g.nextMs) && g.nextMs >= 0))) return false;
  if (g.slow !== undefined && typeof g.slow !== 'boolean') return false;
  if (!(s.ending === null || (s.ending && typeof s.ending === 'object' && isNum(s.ending.atMs) && s.ending.atMs >= 0
    && (s.ending.seen === undefined || typeof s.ending.seen === 'boolean')))) return false;
  return true;
}

export function validateState(s, b = SEA) {
  if (!s || typeof s !== 'object' || s.kind !== 'sea') return false;
  const PRODUCER_IDS = Object.keys(b.producers);
  const RESEARCH_IDS = Object.keys(b.research);
  const BRANCH_ZONES = Object.keys(b.branches);
  const CREATURE_IDS = Object.keys(b.creatures);
  const BLUEPRINT_IDS = Object.keys(b.blueprints);
  for (const k of ['timeMs', 'credits', 'runEarned', 'totalEarned', 'boostMs']) if (!isNum(s[k]) || s[k] < 0 || s[k] > Number.MAX_SAFE_INTEGER) return false;
  if (!isInt(s.taps, 0, Number.MAX_SAFE_INTEGER) || !isInt(s.rngState, 0, 0xffffffff)) return false;
  if (!s.owned || Object.keys(s.owned).sort().join() !== [...PRODUCER_IDS].sort().join()) return false;
  if (!PRODUCER_IDS.every((id) => isInt(s.owned[id], 0, 1e6))) return false;
  if (!isInt(s.hull, 0, b.hull.length - 1)) return false;
  if (!isIdList(s.research, RESEARCH_IDS)) return false;
  if (!s.branches || typeof s.branches !== 'object') return false;
  for (const [zone, pick] of Object.entries(s.branches)) {
    if (!BRANCH_ZONES.includes(zone) || !Object.hasOwn(b.branches[zone].options, pick)) return false;
  }
  if (!isInt(s.records, 0, Number.MAX_SAFE_INTEGER) || !isInt(s.returns, 0, 1e6)) return false;
  if (!isIdList(s.blueprints, BLUEPRINT_IDS)) return false;
  if (!isIdList(s.codex, CREATURE_IDS)) return false;
  if (s.nextCreatureMs !== undefined && (!isNum(s.nextCreatureMs) || s.nextCreatureMs < 0)) return false;
  if (s.creature != null && (typeof s.creature !== 'object' || !CREATURE_IDS.includes(s.creature.id) || !isNum(s.creature.untilMs) || s.creature.untilMs < 0)) return false;
  if (typeof s.demo !== 'boolean' || typeof s.demoEnded !== 'boolean') return false;
  if (s.savedAt !== undefined && (!isNum(s.savedAt) || s.savedAt < 0)) return false;
  if (!validFullFields(s, PRODUCER_IDS)) return false;
  return true;
}

// 코드를 읽어 상태를 돌려준다. 문제가 있으면 이유와 함께 거절하고 아무것도 바꾸지 않는다.
// demo: 지금 실행 중인 에디션
export function importSave(code, { demo = false, b = SEA } = {}) {
  const text = String(code ?? '').replace(/\s+/g, '');
  if (text.length > 65536) return { ok: false, reason: 'format' };
  const parts = text.split('.');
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
  migrateState(state);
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
  const prevSavedAt = state.savedAt;
  try {
    state.savedAt = now;
    const code = exportSave(state);
    // 덮어쓰기 전에 지금 본 슬롯이 멀쩡하면 백업으로 밀어 둔다
    const prev = storage.getItem(STORAGE_KEY);
    if (prev && prev !== code && importSave(prev).ok) storage.setItem(STORAGE_BACKUP_KEY, prev);
    storage.setItem(STORAGE_KEY, code);
    // 쓴 값이 그대로 읽히는지 확인한다. 다르면 실패로 알리고 savedAt도 되돌린다
    if (storage.getItem(STORAGE_KEY) !== code) throw new Error('write verify failed');
    return true;
  } catch {
    state.savedAt = prevSavedAt;
    return false;
  }
}

export function loadFromStorage(storage, opts) {
  try {
    for (const key of [STORAGE_KEY, STORAGE_BACKUP_KEY]) {
      const code = storage?.getItem(key);
      if (!code) continue;
      const r = importSave(code, opts);
      if (!r.ok) continue;
      // 백업으로 살아났으면 본 슬롯도 되살려 다음 저장이 깨진 값을 백업으로 밀지 않게 한다
      if (key !== STORAGE_KEY) {
        try { storage.setItem(STORAGE_KEY, code); } catch { /* 복구 자체는 됐으니 넘어간다 */ }
      }
      return r.state;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearStorage(storage) {
  try {
    storage?.removeItem(STORAGE_KEY);
    storage?.removeItem(STORAGE_BACKUP_KEY);
  } catch {
    // 저장소를 못 쓰는 브라우저면 지울 것도 없다
  }
}
