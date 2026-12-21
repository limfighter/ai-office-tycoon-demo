// 효과음 재생. 소리는 assets/sfx/의 CC0 OGG 파일만 쓴다(내장 합성음 금지, test/rules.test.js 규칙 2).
// 브라우저는 첫 터치 전에는 재생을 거절하고, 파일이 없거나 Audio가 없는 곳도 있다.
// 어떤 경우에도 오류를 밖으로 던지지 않고 조용히 넘어간다. 어느 순간에 어떤 소리를 낼지는 화면 쪽(ui.js)이 정한다.

export const SOUND_NAMES = Object.freeze(['tap', 'buy', 'found', 'zone', 'return', 'end']);

const defaultMakeAudio = (src) => (typeof Audio === 'function' ? new Audio(src) : null);

// makeAudio, now: 테스트에서 가짜를 넣는다. minGapMs: 같은 소리를 이 간격 안에 다시 부르면 한 번만 낸다.
export function createSound({ base = 'assets/sfx/', muted = false, makeAudio = defaultMakeAudio, now = () => Date.now(), minGapMs = 60 } = {}) {
  const cache = new Map();
  const lastAt = new Map();
  let isOff = Boolean(muted);

  function get(name) {
    if (cache.has(name)) return cache.get(name);
    let audio = null;
    try {
      // 정식판 한 파일 빌드는 효과음을 data URI로 넣어 __TRENCH_SFX__에 둔다(scripts/build-full.mjs)
      audio = makeAudio(globalThis.__TRENCH_SFX__?.[name] ?? `${base}${name}.ogg`) ?? null;
      if (audio) audio.preload = 'auto';
    } catch {
      audio = null;
    }
    cache.set(name, audio);
    return audio;
  }

  return {
    // 소리를 냈으면 true. 꺼져 있거나, 모르는 이름이거나, 방금 냈거나, 재생할 수 없으면 false.
    play(name) {
      if (isOff || !SOUND_NAMES.includes(name)) return false;
      const t = now();
      if (lastAt.has(name) && t - lastAt.get(name) < minGapMs) return false;
      const audio = get(name);
      if (!audio) return false;
      lastAt.set(name, t);
      try {
        // 겹쳐 눌리면 처음부터 다시 낸다
        audio.currentTime = 0;
        const p = audio.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
        return true;
      } catch {
        return false;
      }
    },
    setMuted(value) {
      isOff = Boolean(value);
      if (isOff) for (const a of cache.values()) try { a?.pause?.(); } catch { /* 무시 */ }
    },
    isMuted: () => isOff,
    // 미리 읽기: 첫 소리가 늦지 않게 화면이 뜬 뒤 한 번 부른다
    preload() {
      for (const n of SOUND_NAMES) get(n);
    },
  };
}
