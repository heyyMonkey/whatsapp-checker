const children = (node, tag) =>
  Array.isArray(node?.content) ? node.content.filter(c => c?.tag === tag) : [];

const hasError = node =>
  node?.tag === 'error' || (Array.isArray(node?.content) && node.content.some(hasError));

// Ответ WhatsApp -> yes | no | invalid | unknown.
// «no» только при явном ответе «out»: пустой ответ или ошибка - это unknown.
export function classifyReply(reply) {
  if (reply?.attrs?.type !== 'result' || hasError(reply)) return 'unknown';
  const user = children(children(children(reply, 'usync')[0], 'list')[0], 'user')[0];
  const type = children(user, 'contact')[0]?.attrs?.type;
  return { in: 'yes', out: 'no', invalid: 'invalid' }[type] ?? 'unknown';
}

const STOP_AFTER_FAILURES = 3;

// Проверяет номера по очереди и записывает status и note прямо в items.
export async function runCheck(items, lookup, { pause, isStopped = () => false }) {
  let failures = 0;
  let first = true;
  let stopNote = '';
  for (const item of items) {
    if (!item.phone) {
      item.status = 'invalid';
      continue;
    }
    if (!stopNote && !first && !isStopped()) await pause();
    if (!stopNote && isStopped()) stopNote = 'Проверка остановлена';
    if (stopNote) {
      item.status = 'unknown';
      item.note = stopNote;
      continue;
    }
    first = false;
    item.status = 'checking';
    try {
      item.status = await lookup(item.phone);
      if (item.status === 'unknown') item.note = 'WhatsApp не дал точного ответа';
      if (item.status === 'invalid') item.note = 'WhatsApp не принял номер';
    } catch (error) {
      item.status = 'unknown';
      item.note = error?.message || 'Ошибка связи';
    }
    failures = item.status === 'unknown' ? failures + 1 : 0;
    if (failures >= STOP_AFTER_FAILURES) {
      stopNote = 'Проверка прервана: несколько ошибок подряд';
    }
  }
}
