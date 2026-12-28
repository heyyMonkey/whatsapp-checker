export const STATUS_TEXT = {
  yes: 'есть', no: 'нет', invalid: 'неверный номер', unknown: 'не удалось проверить',
  waiting: 'не проверен', checking: 'не проверен'
};

const quote = value => `"${String(value).replaceAll('"', '""')}"`;
// Чужой текст, начинающийся с = + - @, Excel выполнил бы как формулу
const safe = value => (/^[=+\-@]/.test(value) ? `'${value}` : value);

export function toCsv(items) {
  const rows = items.map(i => [
    // ="+7..." не даёт Excel превратить номер в 7,99E+10
    quote(i.phone ? `="${i.phone}"` : safe(i.input)),
    quote(STATUS_TEXT[i.status]),
    quote(i.note)
  ]);
  return '\uFEFF' + [['Номер', 'WhatsApp', 'Комментарий'], ...rows].map(r => r.join(';')).join('\r\n') + '\r\n';
}
