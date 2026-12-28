const children = (node, tag) =>
  Array.isArray(node?.content) ? node.content.filter(c => c?.tag === tag) : [];

const hasError = node =>
  node?.tag === 'error' || (Array.isArray(node?.content) && node.content.some(hasError));

// WhatsApp reply -> yes | no | invalid | unknown.
// "no" only for an explicit "out": an empty reply or an error is unknown.
export function classifyReply(reply) {
  if (reply?.attrs?.type !== 'result' || hasError(reply)) return 'unknown';
  const user = children(children(children(reply, 'usync')[0], 'list')[0], 'user')[0];
  const type = children(user, 'contact')[0]?.attrs?.type;
  return { in: 'yes', out: 'no', invalid: 'invalid' }[type] ?? 'unknown';
}

const STOP_AFTER_FAILURES = 3;

// Checks numbers one by one and writes status and note into items.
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
    if (!stopNote && isStopped()) stopNote = 'Check stopped';
    if (stopNote) {
      item.status = 'unknown';
      item.note = stopNote;
      continue;
    }
    first = false;
    item.status = 'checking';
    try {
      item.status = await lookup(item.phone);
      if (item.status === 'unknown') item.note = 'WhatsApp did not give a clear answer';
      if (item.status === 'invalid') item.note = 'WhatsApp rejected the number';
    } catch (error) {
      item.status = 'unknown';
      item.note = error?.message || 'Connection error';
    }
    failures = item.status === 'unknown' ? failures + 1 : 0;
    if (failures >= STOP_AFTER_FAILURES) {
      stopNote = 'Check aborted: several errors in a row';
    }
  }
}
