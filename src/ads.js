// 보상형 광고 연결부 (docs/launch-plan.md 3절).
// 기본은 꺼짐이고 CrazyGames 묶음에서만 켠다. SDK가 없거나 광고가 실패·취소되면
// 보상은 없고 게임은 그대로 돌아간다. 보상 숫자는 balance 파일에만 두고,
// 여기서는 "성공했을 때 한 번만" onReward를 부르는 것까지만 책임진다.
// 화면 버튼 연결은 UI 몫이라 이 파일은 DOM을 건드리지 않는다.

// CrazyGames SDK v3를 초기화해 돌려준다. 없거나 실패하면 null (던지지 않음).
export async function initCrazyGamesSdk(win = globalThis) {
  try {
    const sdk = win?.CrazyGames?.SDK;
    if (!sdk || typeof sdk.init !== 'function') return null;
    await sdk.init();
    return sdk;
  } catch {
    return null;
  }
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
