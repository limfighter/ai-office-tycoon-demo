// 안내(승무원 자막·새 생물 발견 카드·수심 배너)를 한 번에 하나만 띄우는 대기열 (#229).
// 화면을 직접 만지지 않는 순수 로직이라 테스트로 규칙을 고정한다. 저장하지 않으므로
// 새로 불러오면 비어 있어, 이미 본 안내가 다시 뜨지 않는다.
//
// 규칙:
// - 같은 사건(key)은 지금 떠 있거나 기다리는 동안 한 번만. 자막이 먼저 들어와도
//   같은 사건의 카드·배너가 오면 자막을 그걸로 바꿔 띄운다(같은 말 두 번 방지).
// - 발견 카드·배너는 기다리는 자막보다 먼저. 자막이 떠 있을 때 오면 자막을 내리고
//   바로 띄운다(선체 강화·발견처럼 눌러서 생긴 안내가 자막 뒤에서 늦지 않게).
//   내린 자막은 다시 띄우지 않는다. 숨은 대사 목록에는 남아 있다.
// - 기다리는 자막은 maxPendingTalk개까지만. 넘으면 오래된 자막부터 버려
//   늦은 안내가 쌓이지 않게 한다. 카드·배너는 버리지 않는다.

const isAlert = (item) => item.kind === 'found' || item.kind === 'banner';

export function createNoticeQueue({ maxPendingTalk = 3 } = {}) {
  let current = null;
  const pending = [];

  function enqueue(item) {
    if (item.key) {
      const sameCurrent = current?.key === item.key;
      const samePending = pending.findIndex((p) => p.key === item.key);
      if (sameCurrent || samePending >= 0) {
        const existing = sameCurrent ? current : pending[samePending];
        // 같은 사건의 자막이 먼저 들어왔으면 카드·배너로 바꿔치기한다
        if (isAlert(item) && existing.kind === 'talk') {
          if (sameCurrent) {
            const replaced = current;
            current = item;
            return { action: 'show', item, replaced };
          }
          pending.splice(samePending, 1);
        } else {
          return { action: 'drop', item, reason: 'duplicate' };
        }
      }
    }
    if (!current) {
      current = item;
      return { action: 'show', item };
    }
    if (isAlert(item) && current.kind === 'talk' && current.shown) {
      const replaced = current;
      current = item;
      return { action: 'show', item, replaced };
    }
    if (isAlert(item)) {
      const firstTalk = pending.findIndex((p) => p.kind === 'talk');
      if (firstTalk >= 0) pending.splice(firstTalk, 0, item);
      else pending.push(item);
    } else {
      pending.push(item);
      const talks = pending.filter((p) => p.kind === 'talk');
      if (talks.length > maxPendingTalk) {
        pending.splice(pending.indexOf(talks[0]), 1);
        return { action: 'wait', item, dropped: talks[0] };
      }
    }
    return { action: 'wait', item };
  }

  // 지금 안내가 끝났다. 다음 안내를 현재로 올리고 돌려준다(없으면 null).
  // 끝난 안내가 이미 다른 안내로 바뀌었으면 아무것도 하지 않는다.
  function finish(item) {
    if (current !== item) return null;
    current = pending.shift() ?? null;
    return current;
  }

  return {
    enqueue,
    finish,
    get current() { return current; },
    get pending() { return [...pending]; },
  };
}
