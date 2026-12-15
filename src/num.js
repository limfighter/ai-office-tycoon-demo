// 큰 숫자 표기. 단위 이름은 언어 파일(src/strings.js의 numberUnits)에서 받는다.
// 예: 한국어 [[1e16,'경'],[1e12,'조'],[1e8,'억'],[1e4,'만']], 영어 [[1e15,'Qa'],[1e12,'T'],[1e9,'B'],[1e6,'M'],[1e3,'K']]
export const EN_UNITS = Object.freeze([[1e15, 'Qa'], [1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']]);

// 유효 숫자 3자리 정도로 줄인다: 1.23, 12.3, 123
function short(x) {
  if (x >= 100) return Math.floor(x).toString();
  if (x >= 10) return (Math.floor(x * 10) / 10).toString();
  return (Math.floor(x * 100) / 100).toString();
}

export function formatNumber(n, units = EN_UNITS) {
  if (!Number.isFinite(n)) return '0';
  const sign = n < 0 ? '-' : '';
  const a = Math.abs(n);
  for (const [size, unit] of units) {
    if (a >= size) return `${sign}${short(a / size)}${unit}`;
  }
  // 작은 수: 10 아래는 소수 한 자리까지만
  const value = a < 10 && a % 1 !== 0 ? Math.floor(a * 10) / 10 : Math.floor(a);
  // 0으로 보이면 부호를 붙이지 않는다 (예: -0.05가 -0으로 나오던 것)
  if (value === 0) return '0';
  return `${sign}${value.toLocaleString('en-US')}`;
}

// 남은 시간 표기 (초를 받아 짧게). u: { s, m, h } 단위 글자
export function formatDuration(sec, u = { s: 's', m: 'm', h: 'h' }) {
  if (!Number.isFinite(sec) || sec < 0) return '∞';
  // 올림한 값이 단위 경계를 넘으면 다음 단위로 올린다 (59.5초→1m, 3599초→1h)
  const seconds = Math.max(1, Math.ceil(sec));
  if (seconds < 60) return `${seconds}${u.s}`;
  const minutes = Math.ceil(sec / 60);
  if (minutes < 60) return `${minutes}${u.m}`;
  return `${(Math.ceil(sec / 360) / 10).toString()}${u.h}`;
}
