// 보기 설정(큰 글자, 고대비, 움직임 줄이기). 게임 저장과 따로 이 브라우저에 남긴다.
export const VIEW_KEY = 'ai-office-tycoon.view';
export const VIEW_OPTIONS = ['bigText', 'highContrast', 'lessMotion'];
const CLASS = { bigText: 'big-text', highContrast: 'high-contrast', lessMotion: 'less-motion' };

export function defaultView() {
  return { bigText: false, highContrast: false, lessMotion: false };
}

export function readView(storage) {
  const view = defaultView();
  try {
    const saved = JSON.parse(storage?.getItem(VIEW_KEY) ?? 'null');
    if (saved && typeof saved === 'object') {
      for (const k of VIEW_OPTIONS) if (typeof saved[k] === 'boolean') view[k] = saved[k];
    }
  } catch {
    // 깨진 값이면 기본값으로 시작한다
  }
  return view;
}

export function saveView(storage, view) {
  try {
    storage?.setItem(VIEW_KEY, JSON.stringify(view));
    return Boolean(storage);
  } catch {
    return false;
  }
}

// <html>에 클래스를 붙였다 뗀다. classList만 있으면 되므로 테스트에서는 가짜를 넣는다.
export function applyView(element, view) {
  for (const k of VIEW_OPTIONS) element?.classList?.toggle(CLASS[k], Boolean(view[k]));
}

export function viewClass(key) {
  return CLASS[key];
}
