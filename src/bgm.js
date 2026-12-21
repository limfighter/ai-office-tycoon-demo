// 배경음. assets/bgm/의 CC0 OGG 두 곡을 구역에 따라 돌려 튼다(출처는 docs/REFERENCES.md).
// 브라우저는 사람이 한 번 누르기 전에는 소리를 막으므로, 화면이 첫 탭에서 unlock()을 불러야 튼다.
// 효과음(src/sound.js)과 같은 소리 끄기를 따르고, 탭이 숨으면 멈췄다가 돌아오면 이어 튼다.
// 어떤 경우에도 오류를 밖으로 던지지 않는다.

export const BGM_TRACKS = Object.freeze(['sunlit', 'twilight']);

// 구역별 곡: 햇빛층만 밝은 곡, 그 아래는 모두 어두운 곡(곡이 더 생기면 여기만 늘린다)
export function trackForZone(zone) {
  return zone === 'sunlit' ? 'sunlit' : 'twilight';
}

const defaultMakeMusic = (src) => (typeof Audio === 'function' ? new Audio(src) : null);

// volume: 효과음(1.0)보다 낮게 깐다. makeAudio: 테스트에서 가짜를 넣는다.
export function createMusic({ base = 'assets/bgm/', muted = false, volume = 0.35, makeAudio = defaultMakeMusic } = {}) {
  const cache = new Map();
  let isOff = Boolean(muted);
  let unlocked = false;
  let hidden = false;
  let want = null; // 지금 구역에 맞는 곡
  let playing = null; // 실제로 틀고 있는 곡

  function get(name) {
    if (cache.has(name)) return cache.get(name);
    // 정식판 한 파일 빌드는 배경음을 data URI로 넣어 __TRENCH_BGM__에 둔다(scripts/build-full.mjs).
    // 깊은 곳 곡은 파일 뒤쪽에서 늦게 채워지므로, 아직 없으면 기억하지 않고 다음에 다시 본다
    const bundled = globalThis.__TRENCH_BGM__;
    if (bundled && !bundled[name]) return null;
    let audio = null;
    try {
      audio = makeAudio(bundled?.[name] ?? `${base}${name}.ogg`) ?? null;
      if (audio) {
        audio.loop = true;
        audio.volume = volume;
        audio.preload = 'auto';
      }
    } catch {
      audio = null;
    }
    cache.set(name, audio);
    return audio;
  }

  function stop(name) {
    try { cache.get(name)?.pause?.(); } catch { /* 무시 */ }
  }

  // 지금 틀어야 할 곡과 실제 곡을 맞춘다
  function sync() {
    const target = !isOff && unlocked && !hidden && want ? want : null;
    if (target === playing) return;
    if (playing) stop(playing);
    playing = null;
    if (!target) return;
    const audio = get(target);
    if (!audio) return;
    try {
      const p = audio.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      playing = target;
    } catch {
      playing = null;
    }
  }

  return {
    // 구역이 바뀔 때마다 부른다. 같은 곡이면 끊지 않고 이어 튼다.
    setZone(zone) {
      want = trackForZone(zone);
      sync();
    },
    // 첫 탭·첫 키 입력에서 부른다. 그 전에는 틀지 않는다.
    unlock() {
      unlocked = true;
      sync();
    },
    setMuted(value) {
      isOff = Boolean(value);
      sync();
    },
    setHidden(value) {
      hidden = Boolean(value);
      sync();
    },
    isMuted: () => isOff,
    current: () => playing,
  };
}
