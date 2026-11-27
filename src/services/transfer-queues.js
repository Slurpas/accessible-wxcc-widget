/**
 * Quick transfer buttons: one press makes a blind transfer of the current call.
 *
 * The buttons are set in the Desktop layout (widget property
 * "transferQueues"), never in this published bundle, so tenant IDs and
 * numbers stay in the tenant's own configuration. Each button has a label and
 * either a queue ID or a phone number:
 *
 *   "transferQueues": [
 *     { "label": "Windows", "queueId": "<queue ID>" },
 *     { "label": "Linux",   "dialNumber": "<number that reaches the queue>" }
 *   ]
 *
 * queueId: Webex moves the call into that queue.
 * dialNumber: Webex transfers the call to that number, the way the team's
 * quick-transfer widget does; usually the number of an entry point whose
 * flow puts the call in the queue.
 *
 * Entries that are incomplete (for example the placeholder text in the
 * example layout) get no button, so a half-finished setup never offers a
 * button that cannot work. Problems name the entry and its label, never the
 * number.
 */

export const MAX_TRANSFER_QUEUES = 6;
const MAX_LABEL = 40;
// Queue IDs are UUIDs in current tenants; allow other plain IDs, but never spaces.
const QUEUE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
// Digits with an optional leading +, once spaces, dashes, dots and brackets are dropped.
const DIAL_NUMBER_RE = /^\+?\d{2,20}$/;

const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

/** What a button transfers to, as one comparable string. */
export function transferTarget(q) {
  if (!q) return '';
  return q.dialNumber ? `number:${q.dialNumber}` : `queue:${q.queueId}`;
}

/**
 * @param {unknown} value a list of {label, queueId} or {label, dialNumber}, or the same list as JSON text
 * @returns {{list: ({label: string, queueId: string} | {label: string, dialNumber: string})[], problems: string[]}}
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
  if (!Array.isArray(v)) {
    return { list: [], problems: ['transferQueues must be a list of { "label", "queueId" } or { "label", "dialNumber" }.'] };
  }

  const list = [];
  v.forEach((item, i) => {
    const entry = item && typeof item === 'object' ? item : {};
    const label = typeof entry.label === 'string' ? entry.label.trim() : '';
    const queueId = text(entry.queueId);
    const rawNumber = text(entry.dialNumber);
    const dialNumber = rawNumber.replace(/[\s().-]/g, '');
    const name = `transferQueues[${i}] (${label})`;
    if (!label || label.length > MAX_LABEL) {
      problems.push(`transferQueues[${i}]: "label" is missing or longer than ${MAX_LABEL} characters.`);
    } else if (queueId && rawNumber) {
      problems.push(`${name}: give "queueId" or "dialNumber", not both.`);
    } else if (!queueId && !rawNumber) {
      problems.push(`${name}: needs a "queueId" or a "dialNumber".`);
    } else if (rawNumber && !DIAL_NUMBER_RE.test(dialNumber)) {
      problems.push(`${name}: "dialNumber" is not a phone number.`);
    } else if (queueId && !QUEUE_ID_RE.test(queueId)) {
      problems.push(`${name}: "queueId" is not a queue ID.`);
    } else if (list.length >= MAX_TRANSFER_QUEUES) {
      problems.push(`${name}: more than ${MAX_TRANSFER_QUEUES} buttons; ignored.`);
    } else {
      list.push(rawNumber ? { label, dialNumber } : { label, queueId });
    }
  });
  return { list, problems };
}
