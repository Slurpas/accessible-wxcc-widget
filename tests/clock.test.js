/**
 * The big clock, and every other time the widget shows: Swedish time on the
 * 24-hour clock, whatever the PC's own time zone and language.
 */
import { describe, it, expect } from 'vitest';
import { createClock, swedishTime } from '../src/components/clock.js';
import { formatTime } from '../src/components/dom.js';
import { TIME_ZONE } from '../src/utils/time.js';

describe('Swedish time', () => {
  it('is Europe/Stockholm, with summer and winter time', () => {
    expect(TIME_ZONE).toBe('Europe/Stockholm');
    expect(swedishTime(new Date('2026-07-01T10:05:00Z'))).toEqual({ time: '12:05', date: 'Wednesday 1 July' }); // summer: UTC+2
    expect(swedishTime(new Date('2026-12-01T10:05:00Z'))).toEqual({ time: '11:05', date: 'Tuesday 1 December' }); // winter: UTC+1
  });

  it('uses the 24-hour clock, and the Swedish date just after midnight', () => {
    expect(swedishTime(new Date('2026-11-27T13:07:00Z')).time).toBe('14:07');
    expect(swedishTime(new Date('2026-11-27T23:30:00Z'))).toEqual({ time: '00:30', date: 'Saturday 28 November' });
  });

  it('"Since", Recent calls and team times match the clock', () => {
    expect(formatTime(Date.parse('2026-11-27T13:07:00Z'))).toBe('14:07');
    expect(formatTime(0)).toBe('');
  });
});

describe('createClock', () => {
  /** Timers on a fake clock, so the test controls when a minute passes. */
  function fakeTime(start) {
    let t = start;
    const timers = [];
    return {
      now: () => new Date(t),
      setTimer: (fn, ms) => timers.push({ fn, at: t + ms }),
      clearTimer: (id) => {
        timers[id - 1] = null;
      },
      advanceTo(ms) {
        t = ms;
        timers.forEach((x, i) => {
          if (x && x.at <= t) {
            timers[i] = null;
            x.fn();
          }
        });
      },
      pending: () => timers.filter(Boolean),
    };
  }

  it('shows the time at once and wakes just after each full minute', () => {
    const f = fakeTime(Date.parse('2026-11-27T13:07:42Z'));
    const clock = createClock(f);
    clock.start();
    expect(clock.el.querySelector('.clock-time').textContent).toBe('14:07');
    expect(clock.el.querySelector('.clock-zone').textContent).toBe('Swedish time');
    expect(clock.el.querySelector('.clock-date').textContent).toBe('Friday 27 November');
    expect(f.pending().map((x) => x.at)).toEqual([Date.parse('2026-11-27T13:08:00Z') + 50]);

    f.advanceTo(Date.parse('2026-11-27T13:08:00Z') + 50);
    expect(clock.el.querySelector('.clock-time').textContent).toBe('14:08');
    expect(f.pending().map((x) => x.at)).toEqual([Date.parse('2026-11-27T13:09:00Z') + 50]);

    clock.stop();
    expect(f.pending()).toEqual([]);
  });

  it('is not a live region: a screen reader reads it when the agent goes to it, never every minute', () => {
    const clock = createClock();
    expect(clock.el.getAttribute('aria-live')).toBeNull();
    expect(clock.el.querySelector('[aria-live], [role="status"], [role="timer"], [role="alert"]')).toBeNull();
  });
});
