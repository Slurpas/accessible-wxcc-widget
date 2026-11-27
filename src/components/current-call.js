/**
 * "MY CURRENT CALL" panel: direction and status beside the title, then the
 * large customer number and the queue, then the actions for the call's
 * phase, always in the same place under the call information:
 *
 * - ringing: one big ANSWER button;
 * - connected: the quick transfer buttons, then END CALL.
 *
 * - Transfer buttons (one per queue in the Desktop layout) transfer
 *   the call at once, without a second question: that is what they are for.
 * - Ending always needs a second, explicit "Yes, end call" press; Escape or
 *   Cancel backs out.
 */
import { h, setText } from './dom.js';
import { STRINGS } from '../i18n/strings.js';
import { transferTarget } from '../services/transfer-queues.js';

/** Read phone numbers digit by digit: "+46 46 123" -> "plus 4 6, 4 6, 1 2 3". */
export function spokenNumber(n) {
  const s = String(n || '').trim();
  if (!/^[+\d\s().-]+$/.test(s)) return s; // not a phone number (e.g. an email for digital channels)
  const groups = s
    .replace(/^\+/, '')
    .split(/[\s().-]+/)
    .filter(Boolean)
    .map((g) => g.split('').join(' '));
  return (s.startsWith('+') ? 'plus ' : '') + groups.join(', ');
}

function transferNoteText(t) {
  if (t.phase === 'pending') return STRINGS.transferring(t.label);
  if (t.phase === 'done') return STRINGS.transferred(t.label);
  if (t.phase === 'failed') return STRINGS.transferFailed(t.label, t.reason || '');
  return STRINGS.transferNotConfirmed(t.label);
}

function answerNoteText(a) {
  return a.phase === 'failed' ? STRINGS.answerFailed(a.reason || '') : STRINGS.answerNotConfirmed;
}

export function createCurrentCall({ onEnd = () => {}, onCancel = () => {}, onTransfer = () => {}, onAnswer = () => {} } = {}) {
  const empty = h('p', { class: 'call-empty', text: STRINGS.noCall });
  // Focusable from code only: after ANSWER the keyboard lands on the number, which a screen reader then reads.
  const number = h('p', { class: 'call-number', tabindex: '-1' });

  // ANSWER while the call rings. aria-disabled (not disabled) keeps focus on it while busy.
  const answerLabel = h('span', { class: 'call-answer-label', text: STRINGS.answer });
  const answerBtn = h(
    'button',
    { type: 'button', class: 'call-answer-btn', hidden: true },
    h('span', { class: 'btn-icon', 'aria-hidden': 'true', text: '☎' }),
    answerLabel,
  );
  const answerNote = h('p', { class: 'call-answer-note', tabindex: '-1', hidden: true });
  answerBtn.addEventListener('click', () => {
    if (answerBtn.getAttribute('aria-disabled') === 'true') return;
    if (current) onAnswer(current);
  });
  const dir = h('span', { class: 'badge badge-dir' });
  const state = h('span', { class: 'badge badge-state' });
  // Beside the panel title, so the call information takes one row less.
  const badges = h('p', { class: 'call-badges', hidden: true }, dir, state);
  const queue = h('dd', { class: 'call-queue' });
  // Only the queue: the customer number is already shown large above, and for
  // outdials the "queue" is the outdial entry point, which the agent does not need.
  const queueRow = h('div', { class: 'call-row call-row-queue' }, h('dt', { text: STRINGS.queue }), queue);
  const others = h('p', { class: 'call-others', hidden: true });
  const error = h('p', { class: 'call-error', hidden: true, text: STRINGS.callInfoUnavailable });

  // Quick transfer: a group of big buttons, rebuilt only when the queue list changes.
  const xferButtons = h('div', { class: 'call-xfer-buttons' });
  const xfer = h(
    'div',
    { class: 'call-xfer', role: 'group', 'aria-labelledby': 'awx-h-xfer', hidden: true },
    h('h3', { id: 'awx-h-xfer', class: 'call-xfer-title', text: STRINGS.transferTitle }),
    xferButtons,
  );
  // Result of the last transfer of this call. The widget announces it; the
  // note is the visible copy and takes focus if the pressed button goes away.
  const xferNote = h('p', { class: 'call-xfer-note', tabindex: '-1', hidden: true });
  let queueKey = '';
  /** @type {{btn: HTMLButtonElement, labelEl: HTMLElement, queue: {label: string, queueId?: string, queueName?: string}}[]} */
  let queueButtons = [];

  const endBtn = h('button', { type: 'button', class: 'call-end-btn', text: STRINGS.endCall });
  const endYes = h('button', { type: 'button', class: 'call-end-btn call-end-yes', text: STRINGS.endCallYes });
  const endNo = h('button', { type: 'button', class: 'small-btn call-end-no', text: STRINGS.cancel });
  const endConfirm = h(
    'div',
    { class: 'call-end-confirm', role: 'group', 'aria-label': STRINGS.endCallQuestion, hidden: true },
    h('p', { class: 'call-end-question', 'aria-hidden': 'true', text: STRINGS.endCallQuestion }),
    endYes,
    endNo,
  );
  const endNote = h('p', { class: 'call-end-note', hidden: true });
  const actions = h('div', { class: 'call-actions', hidden: true }, endBtn, endConfirm, endNote);
  let current = null; // call shown now
  let confirming = false;
  let endable = false;

  function showConfirm(on) {
    confirming = on && endable;
    endBtn.hidden = confirming;
    endConfirm.hidden = !confirming;
  }
  function cancel() {
    showConfirm(false);
    endBtn.focus();
    onCancel();
  }
  endBtn.addEventListener('click', () => {
    showConfirm(true);
    endYes.focus();
  });
  endYes.addEventListener('click', () => {
    const call = current;
    showConfirm(false);
    if (call) onEnd(call);
  });
  endNo.addEventListener('click', cancel);
  endConfirm.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      cancel();
    }
  });

  function setQueues(queues) {
    const key = JSON.stringify(queues.map((q) => [q.label, transferTarget(q)]));
    if (key === queueKey) return;
    queueKey = key;
    queueButtons = queues.map((q) => {
      // Text only, no icon: the group title says what the buttons do, and the
      // room goes to the label so three short ones fit on a row.
      const labelEl = h('span', { class: 'call-xfer-label', text: q.label });
      const btn = h('button', { type: 'button', class: 'call-xfer-btn', 'aria-label': STRINGS.transferTo(q.label) }, labelEl);
      btn.addEventListener('click', () => {
        // aria-disabled (not disabled) keeps focus on the button while busy.
        if (btn.getAttribute('aria-disabled') === 'true') return;
        const call = current;
        if (!call) return;
        showConfirm(false);
        onTransfer(call, q);
      });
      return { btn, labelEl, queue: q };
    });
    xferButtons.replaceChildren(...queueButtons.map((b) => b.btn));
  }

  const active = h(
    'div',
    { class: 'call-active', hidden: true },
    h('p', { class: 'call-number-label', text: STRINGS.customerNumber }),
    number,
    h('dl', { class: 'call-details' }, queueRow),
    answerBtn,
    answerNote,
    xfer,
    xferNote,
    actions,
    others,
  );

  const el = h(
    'section',
    { class: 'panel panel-call', 'aria-labelledby': 'awx-h-call' },
    h('div', { class: 'panel-head call-head' }, h('h2', { id: 'awx-h-call', class: 'panel-title', text: STRINGS.myCall }), badges),
    empty,
    active,
    error,
  );

  /**
   * @param {object} snap ContactService snapshot
   * @param {{canEnd?: boolean, pending?: boolean, canAnswer?: boolean,
   *          answer?: {interactionId: string, phase: string, reason?: string} | null,
   *          queues?: {label: string, queueId?: string, queueName?: string}[],
   *          transfer?: {interactionId: string, label: string, target: string, phase: string, reason?: string} | null}} [opts]
   *   canEnd: the profile allows ending calls; pending: END CALL sent;
   *   canAnswer: ANSWER is possible; answer: the last ANSWER press;
   *   queues: quick transfer buttons; transfer: the last transfer request
   */
  function update(snap, opts = {}) {
    const c = snap && snap.primary;
    error.hidden = !(snap && snap.error);
    empty.hidden = !!c;
    active.hidden = !c;
    badges.hidden = !c;
    const sameCall = c && current && c.interactionId === current.interactionId;
    current = c || null;
    if (!sameCall) confirming = false;
    const telephony = !!c && (c.mediaType === 'telephony' || !c.mediaType);
    endable = !!c && !!opts.canEnd && c.callState === 'CONNECTED' && telephony;
    const root = el.getRootNode();
    const focused = root && root.activeElement;
    const wasFocused = endConfirm.contains(focused);
    const xferHadFocus = xfer.contains(focused);
    const answerHadFocus = answerBtn.contains(focused);

    // ANSWER: only for a call that rings for the agent (an outdial rings the customer).
    const ringing = !!c && telephony && c.callState === 'RINGING' && c.direction !== 'OUTBOUND';
    const a = c && opts.answer && opts.answer.interactionId === c.interactionId ? opts.answer : null;
    const answerPending = !!a && a.phase === 'pending';
    answerBtn.hidden = !(opts.canAnswer && ringing);
    answerBtn.setAttribute('aria-disabled', String(answerPending));
    answerBtn.classList.toggle('is-pending', answerPending);
    if (answerPending) answerBtn.setAttribute('aria-busy', 'true');
    else answerBtn.removeAttribute('aria-busy');
    setText(answerLabel, answerPending ? STRINGS.answerPending : STRINGS.answer);
    answerNote.hidden = !(a && ringing && !answerPending);
    if (!answerNote.hidden) {
      answerNote.dataset.kind = a.phase;
      setText(answerNote, answerNoteText(a));
    }

    // Quick transfer
    const queues = Array.isArray(opts.queues) ? opts.queues : [];
    setQueues(queues);
    const t = c && opts.transfer && opts.transfer.interactionId === c.interactionId ? opts.transfer : null;
    const xferPending = !!t && t.phase === 'pending';
    xfer.hidden = !(queues.length && telephony && (c.callState === 'CONNECTED' || xferPending));
    for (const b of queueButtons) {
      const busy = xferPending && t.target === transferTarget(b.queue);
      b.btn.setAttribute('aria-disabled', String(xferPending || !!opts.pending));
      b.btn.classList.toggle('is-pending', busy);
      if (busy) b.btn.setAttribute('aria-busy', 'true');
      else b.btn.removeAttribute('aria-busy');
      setText(b.labelEl, busy ? STRINGS.transferPending : b.queue.label);
    }
    xferNote.hidden = !t;
    if (t) {
      xferNote.dataset.kind = t.phase;
      setText(xferNote, transferNoteText(t));
    }

    actions.hidden = !c || !opts.canEnd || !(endable || opts.pending);
    endBtn.disabled = !!opts.pending || xferPending;
    setText(endBtn, opts.pending ? STRINGS.endCallPending : STRINGS.endCall);
    showConfirm(confirming && !opts.pending && !xferPending);
    if (wasFocused && !confirming && !endBtn.hidden) endBtn.focus();
    // The call left (transferred): keep the keyboard on the result, not on nothing.
    if (xferHadFocus && xfer.hidden && !xferNote.hidden) xferNote.focus();
    // Answered: ANSWER goes away; the keyboard moves to the customer number, not to a
    // transfer button (a second Enter must not transfer the call).
    if (answerHadFocus && answerBtn.hidden && c) number.focus();
    if (!c) return;
    const shown = c.customerNumber || STRINGS.unknownNumber;
    setText(number, shown);
    number.setAttribute('aria-label', c.customerNumber ? spokenNumber(c.customerNumber) : shown);
    setText(dir, c.direction === 'OUTBOUND' ? STRINGS.outbound : c.direction === 'INBOUND' ? STRINGS.inbound : '');
    dir.hidden = !c.direction;
    state.dataset.callState = c.callState;
    setText(state, STRINGS.callState[c.callState] || c.callState);
    setText(queue, c.queue || STRINGS.unknownQueue);
    queueRow.hidden = c.direction === 'OUTBOUND';
    others.hidden = !snap.others;
    setText(others, snap.others ? STRINGS.otherInteractions(snap.others) : '');
  }

  return { el, update };
}
