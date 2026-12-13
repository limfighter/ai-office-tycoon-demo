// 데모 단계별 숫자 세기 (Umami Cloud 무료 요금제).
// UMAMI_WEBSITE_ID가 비어 있으면 스크립트를 넣지 않고 아무것도 보내지 않는다.
// 보내는 것은 단계 이름과 유입 경로(utm_source)뿐이다. 개인정보·식별자는 보내지 않는다.
export const UMAMI_WEBSITE_ID = '348ce263-e3bc-4af9-8193-85f5485d282a';
export const UMAMI_SRC = 'https://cloud.umami.is/script.js';

// 한 브라우저에서 한 번만 세는 단계
export const EVENTS = ['demo-start', 'first-gear', 'first-return', 'demo-end'];
export const SENT_KEY = 'deep-station-sent';

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 유입 경로는 짧은 영문·숫자 이름만 받는다 (그 밖의 값은 버린다)
export function cleanSource(search = '') {
  let v = null;
  try { v = new URLSearchParams(search).get('utm_source'); } catch { return null; }
  if (!v) return null;
  v = v.trim().toLowerCase();
  return /^[a-z0-9._-]{1,40}$/.test(v) ? v : null;
}

const noop = { enabled: false, track() {} };

export function createTracker({
  websiteId = UMAMI_WEBSITE_ID, doc = globalThis.document, win = globalThis, storage = null, search = '',
} = {}) {
  if (!websiteId || !ID_RE.test(websiteId) || !doc) return noop;

  let sent = [];
  try { sent = JSON.parse(storage?.getItem(SENT_KEY) ?? '[]'); } catch { sent = []; }
  if (!Array.isArray(sent)) sent = [];
  const queue = [];
  const source = cleanSource(search);

  const flush = () => {
    const u = win.umami;
    if (!u || typeof u.track !== 'function') return;
    while (queue.length) {
      const [name, data] = queue.shift();
      try { data ? u.track(name, data) : u.track(name); } catch {}
    }
  };

  const s = doc.createElement('script');
  s.defer = true;
  s.src = UMAMI_SRC;
  s.setAttribute('data-website-id', websiteId);
  s.setAttribute('data-do-not-track', 'true');
  s.addEventListener?.('load', flush);
  doc.head.appendChild(s);

  return {
    enabled: true,
    track(name) {
      if (!EVENTS.includes(name) || sent.includes(name)) return;
      sent.push(name);
      try { storage?.setItem(SENT_KEY, JSON.stringify(sent)); } catch {}
      queue.push([name, name === 'demo-start' && source ? { source } : null]);
      flush();
    },
  };
}
