export const STATUS_TEXT = {
  yes: 'yes', no: 'no', invalid: 'invalid number', unknown: 'could not check',
  waiting: 'not checked', checking: 'not checked'
};

const quote = value => `"${String(value).replaceAll('"', '""')}"`;
// Excel would run text starting with = + - @ as a formula
const safe = value => (/^[=+\-@]/.test(value) ? `'${value}` : value);

export function toCsv(items) {
  const rows = items.map(i => [
    // ="+7..." keeps Excel from turning the number into 7.99E+10
    quote(i.phone ? `="${i.phone}"` : safe(i.input)),
    quote(STATUS_TEXT[i.status]),
    quote(i.note)
  ]);
  return '\uFEFF' + [['Number', 'WhatsApp', 'Comment'], ...rows].map(r => r.join(';')).join('\r\n') + '\r\n';
}
