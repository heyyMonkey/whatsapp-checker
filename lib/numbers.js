// Turns the user's text into a list of numbers without duplicates.
export function parseNumbers(text) {
  const seen = new Set();
  const items = [];
  for (const part of String(text).split(/[\r\n,;\t]+/)) {
    // \p{Cf} - invisible characters that come along when copying from contacts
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
  if (!/^\+?\d+$/.test(s)) return bad('This does not look like a phone number');
  let international = s.startsWith('+');
  s = s.replace('+', '');
  if (!international && s.startsWith('00')) {
    international = true;
    s = s.slice(2);
  }
  if (!international && s.length === 11 && s[0] === '8') s = '7' + s.slice(1);
  if (!international && s.length === 10 && s[0] === '9') return bad('Add the country code, for example +7');
  if (s[0] === '0') return bad('Add the country code, for example +7');
  if (s.length < 8) return bad('The number is too short');
  if (s.length > 15) return bad('The number is too long');
  if (s[0] === '7' && s.length !== 11) return bad('+7 must be followed by 10 digits');
  return { phone: '+' + s, note: '' };
}
