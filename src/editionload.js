// 데모판·정식판을 가른다 (docs/full-edition.md 5절).
// 데모판은 src/full/을 아예 불러오지 않는다. 공개 데모 레포에는 src/*.js만 복사하니 src/full/은 들어가지 않는다.
// 정식판은 화면을 띄우기 전에 src/full/의 숫자·문장을 데모 표에 이어 붙인다.
import { DEMO_SEA, SEA, setSea } from './balance.js';
import { STRINGS } from './strings.js';

const freezeDeep = (o) => {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o)) freezeDeep(v);
  }
  return o;
};

// 데모 표에 정식판 표를 이어 붙인 새 표를 만든다. 두 표는 바꾸지 않는다.
export function mergeSea(base, extra) {
  const producers = { ...base.producers };
  for (const [id, over] of Object.entries(extra.producers ?? {})) producers[id] = { ...base.producers[id], ...over };
  return freezeDeep({
    ...structuredClone(base),
    hull: [...base.hull, ...(extra.hull ?? [])].map((h) => ({ ...h })),
    ...(extra.depthBonusPerHull != null ? { depthBonusPerHull: extra.depthBonusPerHull } : {}),
    producers,
    branches: { ...base.branches, ...(extra.branches ?? {}) },
    research: { ...base.research, ...(extra.research ?? {}) },
    blueprints: { ...base.blueprints, ...(extra.blueprints ?? {}) },
    creatures: { ...base.creatures, ...(extra.creatures ?? {}) },
    ...(extra.records ? { records: { ...base.records, ...extra.records } } : {}),
    ...(extra.crew ? { crew: extra.crew } : {}),
    ...(extra.outpost ? { outpost: extra.outpost } : {}),
    ...(extra.signal ? { signal: extra.signal } : {}),
    ...(extra.daily ? { daily: extra.daily } : {}),
  });
}

// 문장 표에 정식판 문장을 더한다 (이미 있는 키는 덮어쓰지 않는다)
export function mergeStrings(strings, extra) {
  for (const [lang, groups] of Object.entries(extra ?? {})) {
    const t = strings[lang];
    if (!t) continue;
    for (const [group, entries] of Object.entries(groups)) {
      t[group] ??= {};
      for (const [k, v] of Object.entries(entries)) t[group][k] ??= v;
    }
  }
  return strings;
}

// importer: 테스트에서 가짜를 넣는다. 돌려주는 값은 지금 쓰는 표.
export async function loadEdition(edition, importer = (path) => import(path)) {
  if (edition !== 'full') return SEA;
  const [{ FULL }, { FULL_STRINGS }] = await Promise.all([importer('./full/balance.js'), importer('./full/strings.js')]);
  const table = mergeSea(DEMO_SEA, FULL);
  setSea(table);
  mergeStrings(STRINGS, FULL_STRINGS);
  return table;
}
