/**
 * Quick transfer buttons: a blind transfer of the current call to a queue.
 *
 * The queues are set in the Desktop layout (widget property
 * "transferQueues"), never in this published bundle, so tenant queue IDs stay
 * in the tenant's own configuration:
 *
 *   "transferQueues": [
 *     { "label": "Windows", "queueId": "<queue ID>" },
 *     { "label": "Linux",   "queueId": "<queue ID>" }
 *   ]
 *
 * Entries that are incomplete (for example the placeholder text in the
 * example layout) get no button, so a half-finished setup never offers a
 * button that cannot work.
 */

export const MAX_TRANSFER_QUEUES = 6;
const MAX_LABEL = 40;
// Queue IDs are UUIDs in current tenants; allow other plain IDs, but never spaces.
const QUEUE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * @param {unknown} value a list of {label, queueId}, or the same list as JSON text
 * @returns {{list: {label: string, queueId: string}[], problems: string[]}}
 */
export function parseTransferQueues(value) {
  const problems = [];
  let v = value;
  if (v === undefined || v === null || v === '') return { list: [], problems };
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return { list: [], problems: ['transferQueues is not valid JSON.'] };
    }
  }
  if (!Array.isArray(v)) return { list: [], problems: ['transferQueues must be a list of { "label", "queueId" }.'] };

  const list = [];
  v.forEach((item, i) => {
    const label = item && typeof item.label === 'string' ? item.label.trim() : '';
    const rawId = item && (typeof item.queueId === 'string' || typeof item.queueId === 'number') ? String(item.queueId) : '';
    const queueId = rawId.trim();
    if (!label || label.length > MAX_LABEL) {
      problems.push(`transferQueues[${i}]: "label" is missing or longer than ${MAX_LABEL} characters.`);
    } else if (!QUEUE_ID_RE.test(queueId)) {
      problems.push(`transferQueues[${i}] (${label}): "queueId" is missing or is not a queue ID.`);
    } else if (list.length >= MAX_TRANSFER_QUEUES) {
      problems.push(`transferQueues[${i}] (${label}): more than ${MAX_TRANSFER_QUEUES} buttons; ignored.`);
    } else {
      list.push({ label, queueId });
    }
  });
  return { list, problems };
}
