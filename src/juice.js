// 손맛 연출 (화면만). 규칙·숫자는 건드리지 않는다 (docs/art-direction.md 8절).
// 움직임 줄이기를 켜면 날아가는 알갱이와 터지는 반짝임은 만들지 않고, 도착했을 때 할 일만 바로 한다.
export const JUICE_MAX = 16;

export function createJuice({ doc = globalThis.document, reduced, random = Math.random } = {}) {
  const isReduced = reduced ?? (() => doc?.documentElement?.classList.contains('less-motion') ?? true);
  let alive = 0;
  const center = (node) => {
    const r = node.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const add = (cls, x, y) => {
    const p = doc.createElement('span');
    p.className = cls;
    p.setAttribute('aria-hidden', 'true');
    p.style.left = `${x}px`;
    p.style.top = `${y}px`;
    doc.body.append(p);
    alive++;
    return p;
  };
  const done = (p) => {
    p.remove();
    alive--;
  };
  const canAnimate = (node) => node && typeof node.getBoundingClientRect === 'function' && !isReduced();

  // from 가운데에서 to 쪽으로 알갱이 n개가 휘어 날아간다. 첫 알갱이가 닿을 때 onArrive
  function fly(from, to, n = 3, onArrive) {
    if (!canAnimate(from) || !canAnimate(to)) {
      onArrive?.();
      return 0;
    }
    const [x0, y0] = center(from);
    const [x1, y1] = center(to);
    let made = 0;
    for (let i = 0; i < n && alive < JUICE_MAX; i++) {
      const p = add('juice-dot', x0, y0);
      const mx = (x0 + x1) / 2 - x0 + (random() - 0.5) * 160;
      const my = Math.min(y0, y1) - y0 - 30 - random() * 60;
      const a = p.animate([
        { transform: 'translate(-50%, -50%) scale(0.6)', opacity: 1 },
        { transform: `translate(calc(-50% + ${mx}px), calc(-50% + ${my}px)) scale(1.15)`, opacity: 1, offset: 0.45 },
        { transform: `translate(calc(-50% + ${x1 - x0}px), calc(-50% + ${y1 - y0}px)) scale(0.45)`, opacity: 0.9 },
      ], { duration: 480 + i * 70, easing: 'cubic-bezier(.3,.1,.4,1)' });
      const first = made === 0;
      a.onfinish = () => {
        done(p);
        if (first) onArrive?.();
      };
      made++;
    }
    if (!made) onArrive?.();
    return made;
  }

  // node 가운데에서 반짝임 n개가 둥글게 터진다
  function burst(node, n = 8, cls = 'juice-spark') {
    if (!canAnimate(node)) return 0;
    const [x, y] = center(node);
    let made = 0;
    for (let i = 0; i < n && alive < JUICE_MAX; i++) {
      const p = add(cls, x, y);
      const ang = (Math.PI * 2 * i) / n + random() * 0.5;
      const dist = 34 + random() * 30;
      const a = p.animate([
        { transform: 'translate(-50%, -50%) scale(1)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(ang) * dist}px), calc(-50% + ${Math.sin(ang) * dist}px)) scale(0.2)`, opacity: 0 },
      ], { duration: 420 + random() * 160, easing: 'ease-out' });
      a.onfinish = () => done(p);
      made++;
    }
    return made;
  }

  return { fly, burst, alive: () => alive };
}
