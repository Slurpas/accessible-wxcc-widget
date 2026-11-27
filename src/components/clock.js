/**
 * Big digital clock with the time in Sweden (Europe/Stockholm), whatever
 * time zone the PC itself is set to, with summer and winter time handled by
 * the browser.
 *
 * It is not a live region: a screen reader reads it when the agent goes to
 * it ("14:05, Swedish time, Friday 27 November"), never by itself every
 * minute.
 */
import { h, setText } from './dom.js';
import { STRINGS } from '../i18n/strings.js';
import { timeOfDay, dayAndDate } from '../utils/time.js';

/** "14:05" and "Friday 27 November" for a moment, in Swedish time. */
export function swedishTime(date) {
  return { time: timeOfDay(date), date: dayAndDate(date) };
}

/**
 * @param {{now?: () => Date, setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout}} [deps] for tests
 */
export function createClock({ now = () => new Date(), setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (id) => clearTimeout(id) } = {}) {
  const time = h('span', { class: 'clock-time' });
  const date = h('span', { class: 'clock-date' });
  const el = h(
    'p',
    { class: 'awx-clock' },
    time,
    h('span', { class: 'clock-side' }, h('span', { class: 'clock-zone', text: STRINGS.clockZone }), date),
  );
  let timer = null;

  function render() {
    const t = swedishTime(now());
    setText(time, t.time);
    setText(date, t.date);
  }

  // Wake just after each full minute, so the clock never lags a minute behind.
  function schedule() {
    timer = setTimer(() => {
      render();
      schedule();
    }, 60000 - (now().getTime() % 60000) + 50);
  }

  function stop() {
    if (timer !== null) clearTimer(timer);
    timer = null;
  }

  return {
    el,
    start() {
      stop();
      render();
      schedule();
    },
    stop,
  };
}
