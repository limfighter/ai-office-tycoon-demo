// 주소에 붙은 ?lang= 값과 저장해 둔 언어 선택을 한 번에 정리한다.
// 주소의 값은 그 한 번만 쓰고 주소에서 빼서, 그 뒤로는 언어 버튼이 저장한 선택이 이기게 한다.
// (예전에는 index.html이 `params.get('lang') || saved` 순서로 골라서, ?lang=ko 주소에서는
//  버튼으로 영어를 골라도 새로 고치면 주소의 ko가 다시 이겼다.)
import { LANGS, pickLang } from './strings.js';

export function resolveLang({ search = '', saved = null, browserLangs = [] } = {}) {
  const params = new URLSearchParams(search);
  const asked = params.get('lang');
  const fromUrl = asked !== null && LANGS.includes(asked);
  const lang = fromUrl ? asked : pickLang(saved, browserLangs);
  if (fromUrl) params.delete('lang');
  const query = params.toString();
  return { lang, search: query ? `?${query}` : '', fromUrl };
}
