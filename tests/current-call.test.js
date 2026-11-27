/**
 * The call panel on its own: which actions it offers in which phase.
 * The number is fictional (Swedish range reserved for drama and tests).
 */
import { describe, it, expect } from 'vitest';
import { createCurrentCall } from '../src/components/current-call.js';

const call = (over = {}) => ({
  interactionId: 'call-1',
  mediaType: 'telephony',
  callState: 'RINGING',
  direction: 'INBOUND',
  customerNumber: '+46 70 174 06 42',
  queue: 'Support (test)',
  ...over,
});

describe('My current call', () => {
  it('offers ANSWER only for a call that rings for the agent', () => {
    const panel = createCurrentCall();
    const btn = panel.el.querySelector('.call-answer-btn');
    panel.update({ primary: call() }, { canAnswer: true });
    expect(btn.hidden).toBe(false);
    panel.update({ primary: call({ direction: 'OUTBOUND' }) }, { canAnswer: true }); // an outdial rings the customer
    expect(btn.hidden).toBe(true);
    panel.update({ primary: call() }, { canAnswer: false }); // Desktop cannot answer for the widget
    expect(btn.hidden).toBe(true);
    panel.update({ primary: call({ callState: 'CONNECTED' }) }, { canAnswer: true });
    expect(btn.hidden).toBe(true);
    panel.update({ primary: call({ mediaType: 'chat' }) }, { canAnswer: true });
    expect(btn.hidden).toBe(true);
  });

  it('shows direction and status beside the title, and nothing there without a call', () => {
    const panel = createCurrentCall();
    const badges = panel.el.querySelector('.call-head .call-badges');
    panel.update({ primary: null });
    expect(badges.hidden).toBe(true);
    panel.update({ primary: call() });
    expect(badges.hidden).toBe(false);
    expect([...badges.children].map((b) => b.textContent)).toEqual(['INBOUND', 'RINGING']);
    expect(panel.el.querySelector('.call-queue').textContent).toBe('Support (test)');
  });

  it('transfer buttons carry their label only, in the layout order', () => {
    const panel = createCurrentCall();
    const queues = [
      { label: 'Windows', queueId: 'q-1' },
      { label: 'Linux', queueId: 'q-2' },
      { label: 'MAC', queueId: 'q-3' },
    ];
    panel.update({ primary: call({ callState: 'CONNECTED' }) }, { queues, canEnd: true });
    const btns = [...panel.el.querySelectorAll('.call-xfer-btn')];
    expect(btns.map((b) => b.textContent)).toEqual(['Windows', 'Linux', 'MAC']);
    expect(btns.map((b) => b.getAttribute('aria-label'))).toEqual(['Transfer to Windows', 'Transfer to Linux', 'Transfer to MAC']);
  });
});
