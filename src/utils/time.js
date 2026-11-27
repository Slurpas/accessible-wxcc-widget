/**
 * Every time the widget shows (the clock, "Since", Recent calls, team
 * updates) is Swedish time (Europe/Stockholm) on the 24-hour clock, whatever
 * time zone and language the PC is set to, so the times always match the
 * big clock. Summer and winter time are handled by the browser.
 */
export const TIME_ZONE = 'Europe/Stockholm';

let formats = null;

function getFormats() {
  if (!formats) {
    formats = {
      time: new Intl.DateTimeFormat('sv-SE', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
      date: new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, weekday: 'long', day: 'numeric', month: 'long' }),
    };
  }
  return formats;
}

/** "14:05" */
export function timeOfDay(date) {
  return getFormats().time.format(date);
}

/** "Friday 27 November" */
export function dayAndDate(date) {
  return getFormats().date.format(date);
}
