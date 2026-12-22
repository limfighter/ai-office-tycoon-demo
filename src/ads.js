// 보상형 광고 연결부 (docs/launch-plan.md 3절).
// 기본은 꺼짐이고 CrazyGames 묶음에서만 켠다. SDK가 없거나 광고가 실패·취소되면
// 보상은 없고 게임은 그대로 돌아간다. 보상 숫자는 balance 파일에만 두고,
// 여기서는 "성공했을 때 한 번만" onReward를 부르는 것까지만 책임진다.
// 화면 버튼 연결은 UI 몫이라 이 파일은 DOM을 건드리지 않는다.

// 보상형 광고 버튼은 CrazyGames 정식 공개(Full Launch) 전까지 꺼 둔다.
// 시험 공개(Basic Launch)에서는 SDK가 있어도 광고가 꺼져 있어, 버튼을 보이면 늘 실패한다.
// 정식 공개 초대를 받으면 이 값만 true로 바꾼다(docs/submit-crazygames.md 5절).
export const REWARDED_ADS_ON = false;

// SDK가 쓸 수 있는 환경. 그 밖(disabled·uninitialized)에서는 메서드가 던진다.
const USABLE_ENV = new Set(['crazygames', 'local']);

// CrazyGames SDK v3를 초기화해 돌려준다. 없거나 실패하거나 쓸 수 없는 환경이면 null (던지지 않음).
// index.html(언어 고르기)과 ui.js(게임 신호)가 같이 부르므로, 한 창에서 init은 한 번만 한다.
const inits = new WeakMap();
export function initCrazyGamesSdk(win = globalThis) {
  const sdk = win?.CrazyGames?.SDK;
  if (!sdk || typeof sdk.init !== 'function') return Promise.resolve(null);
  if (!inits.has(sdk)) {
    inits.set(sdk, (async () => {
      try {
        await sdk.init();
        if (sdk.environment && !USABLE_ENV.has(sdk.environment)) return null;
        return sdk;
      } catch {
        return null;
      }
    })());
  }
  return inits.get(sdk);
}

// 기다리다 ms가 지나면 null. SDK가 늦어도 게임 시작을 막지 않는다.
export function initCrazyGamesSdkWithin(ms, win = globalThis, setTimeoutFn = setTimeout) {
  if (!win?.CrazyGames?.SDK) return Promise.resolve(null);
  return Promise.race([initCrazyGamesSdk(win), new Promise((r) => setTimeoutFn(() => r(null), ms))]);
}

// SDK의 사용자 위치 언어(예: 'ko-KR'). 없으면 null.
export function sdkLocale(sdk = null) {
  try {
    const l = sdk?.user?.systemInfo?.locale;
    return typeof l === 'string' && l ? l : null;
  } catch {
    return null;
  }
}

// 사이트가 소리를 끄라고 하면(muteAudio) true. 바뀌면 onChange(muted)를 부른다.
export function watchSdkMute(sdk = null, onChange = () => {}) {
  const read = () => {
    try { return Boolean(sdk?.game?.settings?.muteAudio); } catch { return false; }
  };
  try { sdk?.game?.addSettingsChangeListener?.(() => onChange(read())); } catch { /* 없으면 처음 값만 */ }
  return read();
}

// CrazyGames 데이터 모듈(클라우드 저장)을 localStorage와 같은 모양으로 감싼다.
// - 읽기: 데이터 모듈이 먼저. 거기 없고 이 기기 localStorage에만 있으면(예전 저장) 데이터 모듈로 옮기고 돌려준다.
// - 쓰기·지우기: 데이터 모듈과 localStorage 둘 다. localStorage는 데이터 모듈이 막혔을 때 이어 쓰는 예비다.
// - 데이터 모듈이 던지면(포털에서 Progress Save를 안 골랐을 때 dataModuleDisabled, 1MB 초과 등)
//   이번 판은 localStorage만 쓴다. 게임은 막지 않는다.
// sdk.data가 없으면 null을 돌려주고, 부르는 쪽은 localStorage를 그대로 쓴다.
export function createPortalStorage(sdk = null, local = null) {
  const data = sdk?.data;
  if (!data || typeof data.getItem !== 'function' || typeof data.setItem !== 'function') return null;
  let broken = false;
  const tryData = (fn) => {
    if (broken) return { ok: false };
    try { return { ok: true, value: fn() }; } catch { broken = true; return { ok: false }; }
  };
  const localGet = (k) => { try { return local?.getItem(k) ?? null; } catch { return null; } };
  const localSet = (k, v) => { try { local?.setItem(k, v); } catch { /* 예비 저장 실패는 넘어간다 */ } };
  const localRemove = (k) => { try { local?.removeItem(k); } catch { /* 없음 */ } };
  return {
    getItem(key) {
      const r = tryData(() => data.getItem(key));
      if (!r.ok) return localGet(key);
      if (r.value != null) return r.value;
      const old = localGet(key);
      if (old != null) tryData(() => data.setItem(key, old));
      return old;
    },
    setItem(key, value) {
      const v = String(value);
      localSet(key, v);
      const r = tryData(() => data.setItem(key, v));
      if (!r.ok && local == null) throw new Error('save failed');
    },
    removeItem(key) {
      localRemove(key);
      tryData(() => data.removeItem?.(key));
    },
    get usingCloud() { return !broken; },
  };
}

// 엔딩처럼 드문 큰 순간에 사이트가 축하를 띄운다.
export function happytime(sdk = null) {
  try { sdk?.game?.happytime?.(); } catch { /* SDK 오류로 게임을 막지 않음 */ }
}

// CrazyGames Full SDK의 gameplayStart/gameplayStop(games에서 필수).
// SDK가 없거나 메서드가 없거나 실패해도 아무 일도 하지 않는다(스크립트 태그는 이 파일이 넣지 않는다).
export function gameplayStart(sdk = null) {
  try { sdk?.game?.gameplayStart?.(); } catch { /* SDK 오류로 게임을 막지 않음 */ }
}

export function gameplayStop(sdk = null) {
  try { sdk?.game?.gameplayStop?.(); } catch { /* SDK 오류로 게임을 막지 않음 */ }
}

// SDK가 종료 콜백(adFinished/adError)을 끝내 안 부르면 일시정지·음소거가
// 안 풀리므로, 이 시간이 지나면 보상 없이 adError와 같은 원복 경로로 강제 종료한다.
export const AD_TIMEOUT_MS = 180_000;

export function createRewardedAds({
  enabled = false,
  sdk = null,
  onReward,
  onAdStart,
  onAdEnd,
  timeoutMs = AD_TIMEOUT_MS,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
} = {}) {
  let inFlight = false;

  const available = () =>
    Boolean(enabled && sdk?.ad && typeof sdk.ad.requestAd === 'function');

  // 광고를 한 번 요청한다. 결과는 { ok, reason }으로만 알리고 예외를 던지지 않는다.
  // ok=true인 경우에만 onReward가 정확히 한 번 불린다. SDK가 콜백을 중복으로
  // 불러도(끝남 뒤 오류, 끝남 두 번 등) 보상과 종료 처리는 한 번뿐이다.
  function showRewarded() {
    if (!available()) return Promise.resolve({ ok: false, reason: 'unavailable' });
    if (inFlight) return Promise.resolve({ ok: false, reason: 'busy' });
    inFlight = true;

    return new Promise((resolve) => {
      let settled = false;
      let started = false;
      let timer = null;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        inFlight = false;
        if (timer !== null) { clearTimeoutFn(timer); timer = null; }
        try { onAdEnd?.(result); } catch { /* 종료 처리가 실패해도 결과는 그대로 */ }
        resolve(result);
      };
      const callbacks = {
        adStarted: () => {
          if (started || settled) return;
          started = true;
          try { onAdStart?.(); } catch { /* 일시정지·음소거 실패로 광고를 막지 않음 */ }
        },
        adFinished: () => {
          if (settled) return;
          try { onReward?.(); } catch { /* 보상 적용 실패는 호출 쪽 책임, 중복 지급은 없음 */ }
          finish({ ok: true, reason: 'finished' });
        },
        adError: () => finish({ ok: false, reason: 'error' }),
      };
      // 강제 종료 타이머: 어떤 경로로 끝나든 finish가 꺼서 두 번 원복되지 않고,
      // 강제 종료 뒤 늦게 온 adFinished는 settled라 보상을 주지 않는다.
      if (timeoutMs > 0) {
        timer = setTimeoutFn(() => finish({ ok: false, reason: 'timeout' }), timeoutMs);
      }
      try {
        const maybePromise = sdk.ad.requestAd('rewarded', callbacks);
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch(() => finish({ ok: false, reason: 'error' }));
        }
      } catch {
        finish({ ok: false, reason: 'error' });
      }
    });
  }

  return { available, showRewarded };
}
