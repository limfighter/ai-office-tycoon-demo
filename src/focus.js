// #137 1번: 목록을 다시 그려도 누르고 있던 키보드 초점이 사라지지 않게 한다.
// 사고 난 뒤 refresh()가 장비·연구·목표 칸을 다시 그리면 document.activeElement가 body로
// 돌아가서, 키보드로는 한 번 사고 나면 같은 자리에서 Enter를 다시 누를 수 없었다.
// 다시 그리기 전에 지금 초점이 간 곳의 '이름'(data-* 키)과 목록에서의 자리를 적어 두고,
// 그린 뒤 같은 것을 찾아 focus({ preventScroll: true })로 돌려준다. 그 자리가 없어졌으면
// (산 연구 카드가 목록에서 빠지는 등) 같은 목록의 옆 카드로, 그것도 없으면 목표 칸의
// 큰 버튼 → 채집 캡슐 순서로 옮긴다. 초점이 아직 살아 있으면 아무것도 건드리지 않는다.

// 목록 상자. 사라지거나 비활성이 될 수 있는 카드를 담고 있어서 자리까지 기억한다
const LISTS = ['[data-gear]', '[data-lab]', '[data-bp]', '.branch-picks'];
// 목록이 통째로 없어졌을 때 마지막으로 붙잡을 곳: 목표 칸의 큰 버튼, 그다음 채집 캡슐
const SAFE = [{ selector: '.goal-foot .up' }, { selector: '[data-tap]' }];

const attr = (v) => String(v).replace(/["\\]/g, '\\$&');

// 누르는 것의 이름. data-* 키로 다시 찾을 수 있는 것만 이름이 있다
function selectorOf(node) {
  const d = node.dataset ?? {};
  if (d.goalBuy) return `[data-goal-buy="${attr(d.goalBuy)}"]`;
  if (d.buy) return `[data-buy="${attr(d.buy)}"]`;
  if (d.research) return `[data-research="${attr(d.research)}"]`;
  if (d.blueprint) return `[data-blueprint="${attr(d.blueprint)}"]`;
  // 선체 버튼은 목표 칸에 둘 있다: 큰 버튼(.goal-foot)과 작은 보조 버튼(.goal-alt)
  if ('hull' in d) return node.closest?.('.goal-alt') ? '.goal-alt [data-hull]' : '.goal-foot [data-hull]';
  if (d.branch && d.pick) return `[data-branch="${attr(d.branch)}"][data-pick="${attr(d.pick)}"]`;
  if (d.amount) return `[data-amount="${attr(d.amount)}"]`;
  return null;
}

// 초점이 간 곳을 나중에 다시 찾을 수 있는 꼴로 적는다. 게임 조작이 아니면(글 입력 칸 등) null
export function focusMemo(node) {
  if (!node || node.nodeType !== 1) return null;
  const selector = selectorOf(node);
  let list = null;
  let index = -1;
  for (const sel of LISTS) {
    const box = node.closest?.(sel);
    if (!box) continue;
    const buttons = [...box.querySelectorAll('button')];
    const at = buttons.indexOf(node);
    if (at >= 0) {
      list = sel;
      index = at;
    }
    break;
  }
  if (!selector && !list) return null;
  return { selector, list, index };
}

// 다시 그리기 전에 부른다. 화면 전체나 글 입력 칸에 초점이 있으면 기억할 것이 없다
export function captureFocus(doc) {
  const node = doc?.activeElement;
  if (!node || node === doc.body || node === doc.documentElement) return null;
  if (node.isConnected === false) return null;
  return focusMemo(node);
}

// 초점을 되돌릴 순서: 같은 것 → 같은 목록의 같은 자리부터 뒤로, 그다음 앞으로 → 목표 칸 → 채집 캡슐
export function focusPlan(memo) {
  if (!memo) return [];
  const plan = [];
  if (memo.selector) plan.push({ selector: memo.selector });
  if (memo.list) plan.push({ list: memo.list, index: memo.index });
  for (const step of SAFE) if (!plan.some((p) => p.selector === step.selector)) plan.push(step);
  return plan;
}

function targets(doc, step) {
  if (step.selector) {
    const node = doc.querySelector(step.selector);
    return node ? [node] : [];
  }
  const box = doc.querySelector(step.list);
  if (!box) return [];
  const buttons = [...box.querySelectorAll('button')];
  const from = Math.max(0, step.index);
  const order = [];
  // 사라진 카드 자리 → 그 뒤 → 그 앞. 연구 목록은 값 순서라 같은 자리가 곧 다음에 살 것이 된다
  for (let i = from; i < buttons.length; i++) order.push(buttons[i]);
  for (let i = Math.min(from, buttons.length) - 1; i >= 0; i--) order.push(buttons[i]);
  return order;
}

// 다시 그린 뒤에 부른다. 초점이 아직 쓸 수 있는 곳에 있으면 손대지 않는다.
// 브라우저는 누르던 단추가 비활성이 되면 blur 이벤트를 보내고 activeElement를 body로 돌리거나
// (또는 잠시 그 단추에 둔 채) 초점을 잃는다. 둘 다 '잃은 것'으로 본다
const lost = (doc, node) => !node || node === doc.body || node === doc.documentElement
  || node.disabled === true || node.isConnected === false;

export function restoreFocus(doc, memo) {
  if (!doc || !memo) return null;
  const active = doc.activeElement;
  if (!lost(doc, active)) return active;
  for (const step of focusPlan(memo)) {
    for (const node of targets(doc, step)) {
      if (node.disabled) continue;
      node.focus?.({ preventScroll: true });
      if (doc.activeElement === node) return node;
    }
  }
  return null;
}
