import { readFileSync } from 'fs';
import { join } from 'path';

// public/reminders.ics is imported by the iPhone Calendar; keep it valid RFC 5545
const raw = readFileSync(join(__dirname, '..', 'public', 'reminders.ics'), 'utf8');

describe('reminders.ics', () => {
  it('uses CRLF line endings and folds lines at 75 bytes', () => {
    expect(raw.endsWith('\r\n')).toBe(true);
    const lines = raw.split('\r\n').slice(0, -1);
    expect(lines.every((l) => !l.includes('\n'))).toBe(true);
    expect(lines.every((l) => Buffer.byteLength(l) <= 75)).toBe(true);
  });

  it('has three daily events, each with an alert, and balanced blocks', () => {
    const unfolded = raw.replace(/\r\n /g, '');
    const count = (re: RegExp) => (unfolded.match(re) ?? []).length;
    expect(count(/^BEGIN:VEVENT$/gm)).toBe(3);
    expect(count(/^RRULE:FREQ=DAILY$/gm)).toBe(3);
    expect(count(/^BEGIN:VALARM$/gm)).toBe(3);
    for (const block of ['VCALENDAR', 'VEVENT', 'VALARM']) {
      expect(count(new RegExp(`^BEGIN:${block}\\r?$`, 'gm'))).toBe(count(new RegExp(`^END:${block}\\r?$`, 'gm')));
    }
    // Floating local times, so 07:15 stays 07:15 in any time zone
    expect(unfolded).not.toMatch(/^DTSTART:.*Z$/m);
    expect(new Set(unfolded.match(/^UID:.*$/gm)).size).toBe(3);
  });
});
