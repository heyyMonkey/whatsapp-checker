// Разбирает текст пользователя в список номеров без повторов.
export function parseNumbers(text) {
  const seen = new Set();
  const items = [];
  for (const part of String(text).split(/[\r\n,;\t]+/)) {
    // \p{Cf} - невидимые символы, которые попадают при копировании из контактов
    const input = part.replace(/\p{Cf}/gu, '').trim();
    if (!input) continue;
    const item = { input, ...normalize(input) };
    const key = item.phone ?? input;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push(item);
  }
  return items;
}

function normalize(input) {
  const bad = note => ({ phone: null, note });
  let s = input.replace(/[\s().\-\u2010-\u2015]/g, '');
  if (!/^\+?\d+$/.test(s)) return bad('Это не похоже на номер');
  let international = s.startsWith('+');
  s = s.replace('+', '');
  if (!international && s.startsWith('00')) {
    international = true;
    s = s.slice(2);
  }
  if (!international && s.length === 11 && s[0] === '8') s = '7' + s.slice(1);
  if (!international && s.length === 10 && s[0] === '9') return bad('Добавь код страны, например +7');
  if (s[0] === '0') return bad('Добавь код страны, например +7');
  if (s.length < 8) return bad('Слишком короткий номер');
  if (s.length > 15) return bad('Слишком длинный номер');
  if (s[0] === '7' && s.length !== 11) return bad('После +7 должно быть 10 цифр');
  return { phone: '+' + s, note: '' };
}
