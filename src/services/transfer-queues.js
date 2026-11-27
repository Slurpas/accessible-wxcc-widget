/**
 * Quick transfer buttons: one press makes a blind transfer of the current call
 * to a queue.
 *
 * The queues are set in the Desktop layout (widget property
 * "transferQueues"), never in this published bundle, so tenant queue IDs stay
 * in the tenant's own configuration:
 *
 *   "transferQueues": [
 *     { "label": "Windows", "queueId": "<queue ID>" },
 *     { "label": "Linux",   "queueName": "<queue name in Webex>" }
 *   ]
 *
 * Like the team's quick-transfer widget (dynamic v12), the button's queue is
 * looked up in the list of queues Webex lets this agent transfer to
 * (vteamList), by ID and otherwise by name (queueName, or else the label).
 * The ID Webex gives for that queue is what the transfer sends.
 *
 * Entries that are incomplete (for example the placeholder text in the
 * example layout) get no button, so a half-finished setup never offers a
 * button that cannot work.
 */

export const MAX_TRANSFER_QUEUES = 6;
const MAX_LABEL = 40;
const MAX_QUEUE_NAME = 100;
// Queue IDs are UUIDs in current tenants; allow other plain IDs, but never spaces.
const QUEUE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

const text = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

/** One comparable string per button, for "which button is busy". */
export function transferTarget(q) {
  return q ? `queue:${q.queueId || ''}|${q.queueName || ''}` : '';
}

/**
 * @param {unknown} value a list of {label, queueId?, queueName?}, or the same list as JSON text
 * @returns {{list: {label: string, queueId?: string, queueName?: string}[], problems: string[]}}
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
    const entry = item && typeof item === 'object' ? item : {};
    const label = typeof entry.label === 'string' ? entry.label.trim() : '';
    const queueId = text(entry.queueId);
    const queueName = text(entry.queueName);
    const name = `transferQueues[${i}] (${label})`;
    if (!label || label.length > MAX_LABEL) {
      problems.push(`transferQueues[${i}]: "label" is missing or longer than ${MAX_LABEL} characters.`);
    } else if (!queueId && !queueName) {
      problems.push(`${name}: needs a "queueId" (or a "queueName").`);
    } else if (queueId && !QUEUE_ID_RE.test(queueId)) {
      problems.push(`${name}: "queueId" is not a queue ID.`);
    } else if (queueName.length > MAX_QUEUE_NAME) {
      problems.push(`${name}: "queueName" is longer than ${MAX_QUEUE_NAME} characters.`);
    } else if (list.length >= MAX_TRANSFER_QUEUES) {
      problems.push(`${name}: more than ${MAX_TRANSFER_QUEUES} buttons; ignored.`);
    } else {
      list.push({ label, ...(queueId && { queueId }), ...(queueName && { queueName }) });
    }
  });
  return { list, problems };
}

// Fields of a vteamList entry that can hold the queue's ID.
const ID_FIELDS = ['analyzerId', 'id', 'queueId', 'uuid', 'dbId'];
// What the transfer sends, best first: Cisco documents analyzerId as the vTeam ID.
const DESTINATION_FIELDS = ['analyzerId', 'id', 'dbId', 'queueId', 'uuid'];

const fieldText = (q, f) => (q[f] === undefined || q[f] === null ? '' : String(q[f]).trim());

/**
 * Find a button's queue in Webex's list of transfer queues, the way the
 * team's quick-transfer widget (v12) does: by ID, otherwise by name
 * (queueName, or else the button label), without regard to case.
 *
 * @param {unknown[]} vteams the vteamList entries
 * @param {{label: string, queueId?: string, queueName?: string}} entry
 * @returns {{to: string, name: string, matchedBy: 'id' | 'name', idField: string} | null}
 */
export function resolveQueue(vteams, entry) {
  const queues = (Array.isArray(vteams) ? vteams : []).filter((q) => q && typeof q === 'object');
  const id = text(entry && entry.queueId);
  const wanted = text((entry && (entry.queueName || entry.label)) || '').toLowerCase();
  let matchedBy = 'id';
  let match = id ? queues.find((q) => ID_FIELDS.some((f) => fieldText(q, f) === id)) : undefined;
  if (!match && wanted) {
    matchedBy = 'name';
    match = queues.find((q) => fieldText(q, 'name').toLowerCase() === wanted);
  }
  if (!match) return null;
  const idField = DESTINATION_FIELDS.find((f) => fieldText(match, f));
  if (!idField) return null;
  return { to: fieldText(match, idField), name: fieldText(match, 'name'), matchedBy, idField };
}

/** The queue list in a vteamList answer (Desktop versions nest it differently). */
export function vteamListFrom(res) {
  const r = res && typeof res === 'object' ? res : {};
  const d = r.data && typeof r.data === 'object' ? r.data : {};
  const dd = d.data && typeof d.data === 'object' ? d.data : {};
  const ddd = dd.data && typeof dd.data === 'object' ? dd.data : {};
  return [dd.vteamList, d.vteamList, ddd.vteamList, r.vteamList].find(Array.isArray) || null;
}
