import { ART_FILES } from './artfiles.js';

// 장비 아이콘. 바깥 그림 없이 작은 SVG를 여기서 직접 그린다. 색은 CSS의 currentColor와 변수에서 온다.
const wrap = (body) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICONS = Object.freeze({
  // 프로펠러 둘 달린 작은 드론
  drone: wrap('<rect x="7" y="10" width="10" height="6" rx="3" class="ic-body"/><circle cx="12" cy="13" r="1.6" class="ic-light"/><path d="M5 9h5M14 9h5M7.5 9v2M16.5 9v2" class="ic-line"/>'),
  // 그물을 끄는 로봇
  net: wrap('<rect x="4" y="6" width="9" height="8" rx="2" class="ic-body"/><circle cx="8.5" cy="10" r="1.5" class="ic-light"/><path d="M13 9l7 2v7l-7 2z" class="ic-net"/><path d="M15 10v9M18 11v7M13 13h7M13 16h7" class="ic-line"/>'),
  // 바퀴 달린 크롤러
  crawler: wrap('<rect x="4" y="8" width="16" height="7" rx="2" class="ic-body"/><circle cx="7" cy="17" r="2" class="ic-dark"/><circle cx="12" cy="17" r="2" class="ic-dark"/><circle cx="17" cy="17" r="2" class="ic-dark"/><path d="M20 10l2-3" class="ic-line"/><circle cx="16" cy="11" r="1.4" class="ic-light"/>'),
  // 둥근 창이 있는 잠수정
  sub: wrap('<ellipse cx="12" cy="13" rx="9" ry="5" class="ic-body"/><rect x="10" y="5" width="4" height="4" rx="1" class="ic-body"/><circle cx="9" cy="13" r="2" class="ic-light"/><circle cx="14.5" cy="13" r="1.4" class="ic-light"/><path d="M21 13h2" class="ic-line"/>'),
  // 둥근 창 모듈 셋을 이은 기지
  station: wrap('<rect x="1" y="11" width="7" height="8" rx="3.5" class="ic-body"/><rect x="8.5" y="8" width="7" height="11" rx="3.5" class="ic-body"/><rect x="16" y="11" width="7" height="8" rx="3.5" class="ic-body"/><circle cx="4.5" cy="15" r="1.3" class="ic-light"/><circle cx="12" cy="12" r="1.3" class="ic-light"/><circle cx="12" cy="16" r="1.3" class="ic-light"/><circle cx="19.5" cy="15" r="1.3" class="ic-light"/>'),
  // 위로 뻗은 엘리베이터
  elevator: wrap('<rect x="9" y="1" width="6" height="22" class="ic-dark"/><rect x="7" y="11" width="10" height="7" rx="1" class="ic-body"/><circle cx="12" cy="14.5" r="1.6" class="ic-light"/>'),
  // 불 켜진 건물 무리
  city: wrap('<rect x="2" y="11" width="6" height="11" class="ic-body"/><rect x="9" y="6" width="6" height="16" class="ic-body"/><rect x="16" y="9" width="6" height="13" class="ic-body"/><path d="M4 14h2M11 9h2M11 13h2M18 12h2M18 16h2M4 18h2" class="ic-light-line"/>'),
  // 아직 잠긴 칸
  locked: wrap('<rect x="6" y="11" width="12" height="9" rx="2" class="ic-dark"/><path d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3" class="ic-line"/>'),
});

// 생성 그림(PNG·WebP)이 있으면 그 경로, 없으면 null. 목록은 src/artfiles.js (docs/art-direction.md 6절)
const HAVE = new Map(ART_FILES.map((f) => [f.replace(/\.(png|webp)$/, ''), f]));
export function artUrl(kind, id) {
  const key = `${kind}/${id}`;
  const file = HAVE.get(key);
  if (!file) return null;
  // 한 파일 빌드(scripts/build-full.mjs)는 그림을 data URI로 넣어 둬요
  return globalThis.__TRENCH_ART__?.[key] ?? `assets/art/${file}`;
}
const img = (cls, url) => `<img class="${cls} art-png" src="${url}" alt="" draggable="false" decoding="async">`;

export function iconSvg(id) {
  const url = artUrl('gear', id);
  return url ? img('icon', url) : (ICONS[id] ?? ICONS.locked);
}

// 생물 그림. 실루엣만 쓰는 단순한 모양이라 도감에서 아직 못 본 것은 같은 그림을 어둡게 보여 준다.
const sea = (body) => `<svg class="creature-art" viewBox="0 0 48 32" aria-hidden="true" focusable="false">${body}</svg>`;

export const CREATURE_ART = Object.freeze({
  // 우산 아래로 촉수가 늘어진 해파리
  moonJelly: sea('<path d="M12 16a12 10 0 0 1 24 0z" class="cr-body"/><circle cx="24" cy="12" r="2.5" class="cr-glow"/><path d="M15 16q1 6-1 12M21 16q1 7 0 13M27 16q-1 7 0 13M33 16q-1 6 1 12" class="cr-line"/>'),
  // 작은 물고기 다섯 마리
  silverShoal: sea('<g class="cr-body"><path d="M4 10l6-3v6zM10 10a5 3 0 0 1 10 0a5 3 0 0 1-10 0"/><path d="M18 20l6-3v6zM24 20a5 3 0 0 1 10 0a5 3 0 0 1-10 0"/><path d="M26 8l5-2.5v5zM31 8a4 2.5 0 0 1 8 0a4 2.5 0 0 1-8 0"/><path d="M8 25l5-2.5v5zM13 25a4 2.5 0 0 1 8 0a4 2.5 0 0 1-8 0"/><path d="M34 26l4-2v4zM38 26a3.5 2 0 0 1 7 0a3.5 2 0 0 1-7 0"/></g>'),
  // 등딱지와 지느러미 넷
  seaTurtle: sea('<ellipse cx="22" cy="17" rx="11" ry="7" class="cr-body"/><path d="M15 12l-6-5M15 22l-6 5M29 12l4-5M29 22l4 5" class="cr-line"/><ellipse cx="37" cy="17" rx="4" ry="3" class="cr-body"/><circle cx="38.5" cy="16" r="1" class="cr-eye"/><path d="M17 14l5 3-5 3M27 14l-5 3 5 3" class="cr-dark-line"/>'),
  // 납작하고 둥근 몸, 위아래 큰 지느러미
  sunfish: sea('<ellipse cx="22" cy="16" rx="12" ry="10" class="cr-body"/><path d="M20 7l2-6 4 7zM20 25l2 6 4-7z" class="cr-body"/><path d="M10 12q-4 4 0 8" class="cr-line"/><circle cx="29" cy="13" r="1.6" class="cr-eye"/>'),
  // 배에 불빛이 줄지은 작은 물고기
  lanternfish: sea('<path d="M6 16l8-6v12z" class="cr-body"/><ellipse cx="26" cy="16" rx="13" ry="6" class="cr-body"/><circle cx="34" cy="14" r="2.2" class="cr-eye"/><g class="cr-glow"><circle cx="18" cy="20" r="1.1"/><circle cx="22" cy="20.6" r="1.1"/><circle cx="26" cy="20.8" r="1.1"/><circle cx="30" cy="20.4" r="1.1"/></g>'),
  // 투명한 몸에 큰 눈
  glassSquid: sea('<path d="M30 16q-6-9-22-6q14 6 0 12q16 3 22-6z" class="cr-clear"/><circle cx="30" cy="16" r="5" class="cr-clear"/><circle cx="31" cy="15" r="2.2" class="cr-eye"/><path d="M35 14q6-2 10 1M35 18q6 2 10-1" class="cr-line"/>'),
  // 위가 평평하고 아래가 둥근 손도끼 모양
  hatchetfish: sea('<path d="M12 9h22l4 4q-6 14-16 14q-8 0-10-10z" class="cr-body"/><path d="M6 13l6-3v8z" class="cr-body"/><circle cx="31" cy="13" r="2.4" class="cr-eye"/><path d="M16 24h14" class="cr-glow-line"/>'),
  // 길게 이어진 구슬 줄
  siphonophore: sea('<path d="M2 18q10-10 22 0t22-2" class="cr-line"/><g class="cr-glow"><circle cx="6" cy="14" r="2"/><circle cx="13" cy="12" r="2"/><circle cx="20" cy="15" r="2"/><circle cx="27" cy="19" r="2"/><circle cx="34" cy="19" r="2"/><circle cx="41" cy="16" r="2"/></g>'),
  // 머리 위 낚싯대 불빛
  anglerfish: sea('<path d="M8 17l-6-6v12z" class="cr-body"/><ellipse cx="22" cy="18" rx="14" ry="10" class="cr-body"/><path d="M30 10q2-8 10-6" class="cr-line"/><circle cx="41" cy="5" r="2.6" class="cr-glow"/><path d="M30 22l6-2-1 3 3-1" class="cr-dark-line"/><circle cx="29" cy="14" r="1.6" class="cr-eye"/>'),
  // 커다란 입과 가는 꼬리
  gulperEel: sea('<path d="M30 6l16 10-16 12q-6-10 0-22z" class="cr-body"/><path d="M30 16q-12 2-18 8t-10 0" class="cr-line"/><circle cx="2.5" cy="24" r="1.6" class="cr-glow"/><circle cx="33" cy="12" r="1.2" class="cr-eye"/>'),
  // 망토처럼 펼친 다리
  vampireSquid: sea('<path d="M24 4q8 0 8 9H16q0-9 8-9z" class="cr-body"/><path d="M14 13h20l4 12-6-4-4 6-4-6-4 6-4-6-6 4z" class="cr-body"/><circle cx="20" cy="11" r="1.6" class="cr-glow"/><circle cx="28" cy="11" r="1.6" class="cr-glow"/>'),
  // 귀 같은 지느러미 둘
  dumbo: sea('<ellipse cx="24" cy="13" rx="8" ry="9" class="cr-body"/><path d="M16 9q-8-4-10 2q4 3 10 1zM32 9q8-4 10 2q-4 3-10 1z" class="cr-glow"/><path d="M18 20q-2 6-6 8M22 21q0 6-2 9M26 21q0 6 2 9M30 20q2 6 6 8" class="cr-line"/><circle cx="21" cy="13" r="1.3" class="cr-eye"/><circle cx="27" cy="13" r="1.3" class="cr-eye"/>'),
});

// 생물마다 다른 몸 색·빛 색·크기(1 = 78×56). 화면 연출용이라 밸런스 숫자가 아니다.
export const CREATURE_LOOK = Object.freeze({
  moonJelly: Object.freeze({ body: '#b9e6ff', glow: '#e9f7ff', size: 0.9, y: 12 }),
  silverShoal: Object.freeze({ body: '#d5e2ee', glow: '#ffffff', size: 1.05, y: 30 }),
  seaTurtle: Object.freeze({ body: '#7fd39a', glow: '#c6f5a6', size: 1.15, y: 22 }),
  sunfish: Object.freeze({ body: '#c9cfe0', glow: '#fff1c2', size: 1.3, y: 8 }),
  lanternfish: Object.freeze({ body: '#5f86c7', glow: '#7df9ff', size: 0.85, y: 26 }),
  glassSquid: Object.freeze({ body: '#a8f0ff', glow: '#e7fdff', size: 1.0, y: 14 }),
  hatchetfish: Object.freeze({ body: '#b8c2d6', glow: '#8cf0ff', size: 0.85, y: 34 }),
  siphonophore: Object.freeze({ body: '#ff9ac9', glow: '#ffd1ea', size: 1.25, y: 18 }),
  anglerfish: Object.freeze({ body: '#4d5f86', glow: '#ffe27a', size: 1.2, y: 24 }),
  gulperEel: Object.freeze({ body: '#5b4f86', glow: '#ff8ad8', size: 1.15, y: 30 }),
  vampireSquid: Object.freeze({ body: '#b5455f', glow: '#7dd3ff', size: 1.0, y: 12 }),
  dumbo: Object.freeze({ body: '#ffb08a', glow: '#ffe0cc', size: 0.9, y: 20 }),
});

// 생물 그림에 그 생물의 색을 입힐 style 문자열
// 정식판 생물 그림은 src/full/에 두고 시작할 때 여기에 더한다(src/editionload.js)
const EXTRA_ART = new Map();
const EXTRA_LOOK = new Map();
export function addCreatureArt(id, svg, look) {
  if (svg) EXTRA_ART.set(id, svg.startsWith('<svg') ? svg : sea(svg));
  if (look) EXTRA_LOOK.set(id, Object.freeze({ ...look }));
}

export function creatureStyle(id) {
  const l = CREATURE_LOOK[id] ?? EXTRA_LOOK.get(id);
  return l ? `--cr-body:${l.body};--cr-glow:${l.glow};--cr-size:${l.size};--cr-y:${l.y}%` : '';
}

// lazy: 도감처럼 한꺼번에 많이 깔리고 대부분 화면 밖인 곳은 보일 때 불러요(첫 화면 불러오기를 가볍게).
// 브라우저의 loading="lazy"는 화면에서 1~2천 px 떨어진 그림도 미리 받아서, 주소를 data-src에 두고
// 화면이 직접 보일 때 src로 옮겨요(src/ui.js 도감)
export function creatureSvg(id, { lazy = false } = {}) {
  const url = artUrl('creatures', id);
  if (!url) return CREATURE_ART[id] ?? EXTRA_ART.get(id) ?? '';
  const tag = img('creature-art', url);
  return lazy ? tag.replace('<img ', '<img loading="lazy" ').replace(' src="', ' data-src="') : tag;
}

// 바다 장면 아래쪽 지형. 구역마다 다른 실루엣을 한 그림 안에 두고 CSS로 하나만 보인다.
// 색은 장면의 --far, --mid, --near 변수에서 온다. 먼 층·중간 층·바닥을 따로 묶어 수심에 따라 다르게 움직인다(패럴랙스).
const FLOOR = '<g class="pl pl-near"><path class="t-near" d="M0 106Q60 99 120 107T240 103T400 107V120H0z"/></g>';
export const TERRAIN = `<svg class="terrain" viewBox="0 0 400 120" preserveAspectRatio="none" aria-hidden="true" focusable="false">
  <g class="tz tz-sunlit">
    <g class="pl pl-far"><path class="t-far" d="M-20 70Q40 50 80 62T160 58T240 64T320 52T420 60V120H-20z"/></g>
    <g class="pl pl-mid"><path class="t-mid" d="M0 92Q30 78 60 88Q90 70 120 86Q150 80 180 90Q220 74 260 88Q300 80 340 90Q370 78 400 86V120H0z"/>
    <path class="t-coral" d="M72 86v-16m0 6l-7-9m7 4l7-10M302 88v-14m0 6l-6-8m6 3l6-9M196 88v-9m0 3l-4-5m4 2l4-6"/></g>
    <g class="kelp"><path class="t-kelp" d="M28 120Q20 100 30 84T24 46"/><path class="t-kelp" d="M40 120Q48 98 38 80T44 56"/><path class="t-kelp" d="M362 120Q354 96 366 78T360 40"/><path class="t-kelp" d="M376 120Q384 100 374 86T380 64"/></g>
    ${FLOOR}
  </g>
  <g class="tz tz-twilight">
    <g class="pl pl-far"><path class="t-far" d="M-20 50L30 40L60 58L90 34L130 56L170 46L210 62L250 38L290 54L330 44L370 60L420 48V120H-20z"/></g>
    <g class="pl pl-mid"><path class="t-mid" d="M0 90L25 80L50 88L80 72L110 86L150 78L190 92L230 76L270 88L310 74L350 90L400 82V120H0z"/>
    <path class="t-coral" d="M110 86q5-20-2-36M250 80q-4-18 5-32M352 90q3-14-4-26M58 88q-3-12 3-20"/>
    <g class="t-sponge"><rect x="150" y="70" width="6" height="16" rx="3"/><rect x="158" y="76" width="5" height="11" rx="2.5"/><rect x="292" y="66" width="6" height="18" rx="3"/></g></g>
    ${FLOOR}
  </g>
  <g class="tz tz-deep">
    <g class="pl pl-far"><path class="t-far" d="M-20 76Q100 60 200 72T420 66V120H-20z"/></g>
    <g class="pl pl-mid"><path class="plume" d="M70 66q-6-14 2-26t-2-28M300 60q6-14-2-26t3-26"/>
    <path class="t-mid" d="M60 120L66 70L76 70L82 120zM148 120L153 86L161 86L166 120zM290 120L296 64L306 64L312 120zM340 120L343 92L349 92L352 120z"/>
    <g class="t-vent"><ellipse cx="71" cy="70" rx="6" ry="2.5"/><ellipse cx="157" cy="86" rx="5" ry="2"/><ellipse cx="301" cy="64" rx="6" ry="2.5"/><ellipse cx="346" cy="92" rx="4" ry="1.6"/></g></g>
    ${FLOOR}
    <g class="t-dots"><circle cx="30" cy="112" r="1.4"/><circle cx="118" cy="110" r="1.2"/><circle cx="214" cy="113" r="1.5"/><circle cx="252" cy="109" r="1.1"/><circle cx="380" cy="112" r="1.3"/></g>
  </g>
</svg>`;

// 관측창을 지나가는 작은 물고기 한 마리 (장식, 누를 수 없음)
export const FISH = '<span class="fish"><svg viewBox="0 0 16 8" aria-hidden="true" focusable="false"><path d="M0 4q5-4 11-1l5-3v8l-5-3q-6 3-11-1z"/></svg></span>';

// 채집 버튼 안의 집게
export const CLAW = '<svg class="claw" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2v6M8 9h8M9 9q-4 3-3 8l2 3M15 9q4 3 3 8l-2 3M10 14l2 2 2-2"/></svg>';

// 관측창 한가운데 바닥에 앉은 기지: 둥근 창이 줄지은 모듈 넷을 짧은 통로로 이었다.
// 가운데 허브 위 유리 돔이 채집 캡슐(채집 버튼)을 받치는 자리이고, 허브 밑 해치에서 장비가 나간다.
// 계측기·부식·잔선 없이 덩어리 몇 개와 창 불빛만 쓴다 (비주얼 1번)
const winRow = (x0, y, n, gap, r = 3.2) => Array.from({ length: n }, (_, i) => `<circle cx="${x0 + i * gap}" cy="${y}" r="${r}" class="b-win"/>`).join('');
const BASE_SVG = `<svg class="base-art" viewBox="0 0 320 110" aria-hidden="true" focusable="false">
  <g class="b-legs"><rect x="30" y="92" width="4" height="18"/><rect x="66" y="92" width="4" height="18"/><rect x="122" y="96" width="5" height="14"/>
    <rect x="193" y="96" width="5" height="14"/><rect x="250" y="92" width="4" height="18"/><rect x="286" y="92" width="4" height="18"/></g>
  <rect x="74" y="68" width="34" height="12" rx="3" class="b-tube"/><rect x="212" y="68" width="34" height="12" rx="3" class="b-tube"/>
  <rect x="10" y="56" width="80" height="38" rx="19" class="b-mod"/>
  <rect x="230" y="56" width="80" height="38" rx="19" class="b-mod"/>
  <rect x="244" y="36" width="20" height="24" rx="6" class="b-mod"/><circle cx="254" cy="32" r="4" class="b-beacon"/>
  <path d="M118 46a42 30 0 0 1 84 0z" class="b-dome"/><path d="M128 42a32 20 0 0 1 22-16" class="b-shine"/>
  <rect x="100" y="44" width="120" height="54" rx="27" class="b-mod b-hub"/>
  <rect x="110" y="52" width="100" height="5" rx="2.5" class="b-band"/>
  ${winRow(30, 75, 4, 13)}${winRow(250, 75, 4, 13)}${winRow(124, 72, 6, 14.4, 4.2)}
  <rect x="148" y="94" width="24" height="7" rx="3" class="b-hatch"/>
</svg>`;
export const BASE = artUrl('base', 'station') ? img('base-art', artUrl('base', 'station')) : BASE_SVG;
