/**
 * Minimal logger.
 *
 * Privacy rule: callers must only pass short, non-sensitive messages
 * (event names, error messages, counts). Never pass ANI/DNIS, customer
 * names or whole SDK payloads. As a second line of defence, any object
 * argument is reduced to its type name before it is written, and an error
 * is reduced to its reason and a few IDs (see describeError).
 *
 * Inside Desktop the SDK logger is used, so logs end up in the normal
 * Desktop log collection that administrators already handle.
 */

const PREFIX = 'accessible-wxcc-widget';

let sink = {
  info: (...a) => console.info(`${PREFIX}:`, ...a),
  warn: (...a) => console.warn(`${PREFIX}:`, ...a),
  error: (...a) => console.error(`${PREFIX}:`, ...a),
};

/** Reduce arguments to safe primitives. Objects are never written. */
export function sanitize(args) {
  return args.map((a) => {
    if (a instanceof Error) return describeError(a);
    if (a === null || a === undefined) return String(a);
    if (typeof a === 'object') return `[${Array.isArray(a) ? 'array' : 'object'}]`;
    return a;
  });
}

export function setLogSink(next) {
  if (next && typeof next.info === 'function') sink = next;
}

export const log = {
  info: (...a) => sink.info(...sanitize(a)),
  warn: (...a) => sink.warn(...sanitize(a)),
  error: (...a) => sink.error(...sanitize(a)),
};

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
// Seven or more digits, maybe with spaces or dashes: a phone number. Not part
// of an ID. (No lookbehind: older Safari cannot parse it.)
const NUMBER_RE = /(^|[^\w-])\+?\d(?:[\s-]?\d){6,}(?![\w-])/g;
const SAFE_ID_RE = /^[\w.:-]{1,100}$/;

const asObject = (v) => (v && typeof v === 'object' ? v : {});

function firstText(...values) {
  for (const v of values) {
    if (typeof v === 'string' && v.trim()) return v.replace(/\s+/g, ' ').trim();
  }
  return '';
}

function firstCode(...values) {
  for (const v of values) {
    if (typeof v === 'number' && Number.isFinite(v) && v !== 0) return String(v);
    if (typeof v === 'string' && SAFE_ID_RE.test(v.trim()) && v.trim() !== '0') return v.trim();
  }
  return '';
}

function clip(text, max) {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

/**
 * The few things worth knowing about a failed request, read from the places
 * Webex Desktop puts them. Nothing else is copied.
 *
 * Desktop rejects with an Err.Details whose message is empty:
 * - after an HTTP error (for example 400) Webex's answer is in details.msg
 *   ({errorType, errorMessage, reasonCode}) and the request's tracking ID in
 *   details.trackingId (the same fields Cisco's Contact Center SDK reads);
 * - after a "...Failed" event the event is in details, its reason in
 *   details.data.reason.
 * Some services answer in the API gateway format {error: {reason, message:
 * [{description}]}} instead.
 */
export function errorInfo(err) {
  if (typeof err === 'string') return { reason: firstText(err), reasonCode: '', status: '', id: '', trackingId: '' };
  const e = asObject(err);
  const details = asObject(e.details);
  const body = asObject(details.msg);
  const event = asObject(details.data || e.data);
  const gateway = asObject(body.error);
  const gatewayText = Array.isArray(gateway.message)
    ? firstText(...gateway.message.map((m) => asObject(m).description))
    : gateway.message;
  const status = [details.status, details.statusCode, body.statusCode, body.status, e.status, e.statusCode].find(
    (v) => Number.isInteger(v) && v >= 100 && v <= 599,
  );
  return {
    reason: firstText(
      err instanceof Error ? err.message : '',
      details.msg,
      body.errorMessage,
      body.reason,
      body.message,
      gatewayText,
      gateway.reason,
      event.reason,
      details.reason,
      e.reason,
      body.errorType,
    ),
    reasonCode: firstCode(body.reasonCode, event.reasonCode, details.reasonCode, e.reasonCode),
    status: status ? String(status) : '',
    id: firstCode(err instanceof Error ? e.id : '', e.code),
    trackingId: firstCode(details.trackingId, body.trackingId, event.trackingId, e.trackingId),
  };
}

/**
 * Turn any thrown value into a short reason the agent can hear: Webex's own
 * words when it gave any. IDs are left out (a screen reader would spell them
 * out) and the text is kept short.
 */
export function errorReason(err) {
  if (!err) return 'Unknown error';
  const { reason, reasonCode, status } = errorInfo(err);
  if (reason) return clip(reason.replace(UUID_RE, '(ID)'), 160);
  if (reasonCode || status) return `Webex error code ${reasonCode || status}`;
  return 'Unknown error';
}

/**
 * One line for the log: the reason (phone numbers masked) and the IDs that
 * let Cisco support find the request. Never the payload.
 */
export function describeError(err) {
  const { reason, reasonCode, status, id, trackingId } = errorInfo(err);
  const name = err instanceof Error && err.name ? err.name : 'Error';
  const extra = [
    id && `id=${id}`,
    reasonCode && `reasonCode=${reasonCode}`,
    status && `status=${status}`,
    trackingId && `trackingId=${trackingId}`,
  ].filter(Boolean);
  const text = clip(reason, 300).replace(NUMBER_RE, (_, before) => `${before}[number]`);
  return `${name}: ${text || '(no reason given)'}${extra.length ? ` [${extra.join(', ')}]` : ''}`;
}
