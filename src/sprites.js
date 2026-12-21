import { artUrl } from './art.js';

// 사무실 캐릭터 픽셀 그림. 외부 그림 없이 16×14 칸을 여기서 직접 찍는다.
// 글자 뜻: . 빈칸, k 테두리(글자색), c 캐릭터 색, s 피부, e 눈(깜빡임), h 머리카락, a 소품, w 흰색
export const SPRITE_W = 16;
export const SPRITE_H = 14;

const BASE = [
  '................',
  '....kkkkkkkk....',
  '...khhhhhhhhk...',
  '...khhhhhhhhk...',
  '...khsssssshk...',
  '...kssssssssk...',
  '...ksessssesk...',
  '...kssssssssk...',
  '...kssskksssk...',
  '....kssssssk....',
  '..kkkkksskkkkk..',
  '.kcccccccccccck.',
  '.kcccccccccccck.',
  '.kcccccccccccck.',
];

// 캐릭터마다 바꾸는 줄과 칸, 색
export const SPRITES = Object.freeze({
  // 소나: 가르마 머리, 안경, 넥타이
  ponder: {
    colors: { s: '#f3cfa9', h: '#4a3426', a: '#26306b' },
    rows: { 4: '...khhhsssshk...', 6: '...kaeassaeak...' },
    points: [[11, 7, 'a'], [11, 8, 'a'], [12, 7, 'a'], [12, 8, 'a'], [13, 7, 'a'], [13, 8, 'a']],
  },
  // 핀: 챙 모자, 가방끈
  stride: {
    colors: { s: '#c98d5e', h: '#2b2420', a: '#e0a31a' },
    rows: { 2: '...kaaaaaaaak...', 3: '...kaaaaaaaakkk.' },
    points: [[11, 3, 'a'], [12, 4, 'a'], [13, 5, 'a']],
  },
  // 볼트: 헤드셋과 마이크
  tinker: {
    colors: { s: '#e8b98a', h: '#9a4a1f', a: '#3a3f4b' },
    rows: { 1: '...akkkkkkkka...', 2: '..akhhhhhhhhka..', 3: '..akhhhhhhhhka..' },
    points: [[5, 2, 'a'], [6, 2, 'a'], [7, 2, 'a'], [5, 13, 'a'], [6, 13, 'a'], [7, 13, 'a'], [8, 3, 'a'], [8, 4, 'a']],
  },
});

// 한 캐릭터의 칸 지도 (줄 문자열 배열)
export function spriteMap(id) {
  const def = SPRITES[id];
  const rows = BASE.map((r, i) => def.rows[i] ?? r).map((r) => r.split(''));
  for (const [y, x, ch] of def.points) rows[y][x] = ch;
  return rows.map((r) => r.join(''));
}

const CLASS = { k: 'px-k', c: 'px-c' };

// 같은 색이 이어진 칸은 하나의 사각형으로 묶어 SVG를 만든다
export function spriteSvg(id) {
  // 생성 그림이 있으면 그 얼굴을 쓴다 (docs/art-direction.md)
  const src = artUrl('crew', id);
  if (src) {
    return `<img class="sprite art-png" src="${src}" alt="" draggable="false" decoding="async">`;
  }
  const def = SPRITES[id];
  const map = spriteMap(id);
  const fillOf = (ch) => (CLASS[ch] ? `class="${CLASS[ch]}"` : `fill="${ch === 'w' ? '#ffffff' : def.colors[ch]}"`);
  const rects = [];
  const eyes = [];
  map.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x] === 'e' ? 's' : row[x];
      let end = x + 1;
      while (end < row.length && (row[end] === 'e' ? 's' : row[end]) === ch) end++;
      if (ch !== '.') rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" ${fillOf(ch)}/>`);
      x = end;
    }
    [...row].forEach((ch, i) => { if (ch === 'e') eyes.push(`<rect x="${i}" y="${y}" width="1" height="1" class="px-k eye"/>`); });
  });
  return `<svg class="sprite" viewBox="0 0 ${SPRITE_W} ${SPRITE_H}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${rects.join('')}${eyes.join('')}</svg>`;
}
