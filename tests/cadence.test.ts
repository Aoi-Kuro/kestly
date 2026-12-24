import { describe, expect, it } from 'vitest';

import { cadenceAt, claimGapMs, closedCheck, fixedCheckAt, GAPS, laneAt, LANES, maxDownloads, registrarTime, PILE_MAX } from '../supabase/functions/_shared/cadence';
import { placesMoving } from '../src/lib/keydates';
import { daysScale, quietCuts } from '../src/tide/scale';

const almaty = (s: string) => Date.parse(`${s.replace(' ', 'T')}+05:00`);
const OPENS = [almaty('2026-12-22 09:00:00'), almaty('2026-12-22 11:00:00')];

describe('cadenceAt', () => {
    it('is every 15 s for the first 5 minutes after an opening', () => {
        expect(cadenceAt(almaty('2026-12-22 09:00:00'), OPENS)).toBe('burst');
        expect(cadenceAt(almaty('2026-12-22 09:04:59'), OPENS)).toBe('burst');
    });
    it('is every minute until an hour after it', () => {
        expect(cadenceAt(almaty('2026-12-22 09:05:00'), OPENS)).toBe('active');
        expect(cadenceAt(almaty('2026-12-22 09:59:59'), OPENS)).toBe('active');
    });
    it('is every 5 minutes in the day otherwise', () => {
        expect(cadenceAt(almaty('2026-12-22 08:59:59'), OPENS)).toBe('day');
        expect(cadenceAt(almaty('2026-12-22 10:00:00'), OPENS)).toBe('day');
        expect(cadenceAt(almaty('2026-12-22 08:00:00'), [])).toBe('day');
        expect(cadenceAt(almaty('2026-12-22 21:59:59'), [])).toBe('day');
    });
    it('is every 10 minutes from 22:00 to 08:00 Almaty time', () => {
        expect(cadenceAt(almaty('2026-12-22 22:00:00'), [])).toBe('night');
        expect(cadenceAt(almaty('2026-12-23 03:00:00'), [])).toBe('night');
        expect(cadenceAt(almaty('2026-12-23 07:59:59'), [])).toBe('night');
    });
    it('lets an opening win over the night', () => {
        expect(cadenceAt(almaty('2026-12-22 23:01:00'), [almaty('2026-12-22 23:00:00')])).toBe('burst');
    });
});

describe('fixedCheckAt', () => {
    const at = (s: string, burst = false) => fixedCheckAt(almaty(`2026-12-22 ${s}`), burst);
    it('is 10 s past every hour, for the minute job only', () => {
        expect(at('09:00:01')).toBe(almaty('2026-12-22 09:00:10'));
        expect(at('03:00:01')).toBe(almaty('2026-12-22 03:00:10'));
        expect(at('09:00:11', true)).toBeNull();
        expect(at('09:01:00')).toBeNull();
    });
    it('is 60 and 30 s before each daytime hour', () => {
        expect(at('08:59:01')).toBe(almaty('2026-12-22 08:59:00'));
        expect(at('08:59:14', true)).toBe(almaty('2026-12-22 08:59:30'));
        expect(at('07:59:01')).toBe(almaty('2026-12-22 07:59:00'));
        expect(at('08:58:59')).toBeNull();
        expect(at('08:58:59', true)).toBeNull();
    });
    it('leaves the night alone', () => {
        expect(at('21:59:01')).toBeNull();
        expect(at('02:59:14', true)).toBeNull();
        expect(at('06:59:01')).toBeNull();
    });
});

describe('after registration closes', () => {
    const closes = almaty('2027-01-22 17:30:00'), ends = almaty('2027-03-10 17:30:00');
    const at = (now: string, saved: string | null) => closedCheck(almaty(now), closes, ends, saved === null ? null : almaty(saved));
    it('downloads as usual until the add deadline', () => {
        expect(at('2027-01-22 17:29:59', '2027-01-22 17:25:00')).toBe('open');
        expect(closedCheck(almaty('2030-01-01 00:00:00'), null, null, null)).toBe('open');
    });
    it('once more right after it, until numbers from after it are saved', () => {
        expect(at('2027-01-22 17:30:00', '2027-01-22 17:29:30')).toBe('last');
        expect(at('2027-01-22 17:34:00', '2027-01-22 17:29:30')).toBe('last');
        expect(at('2027-01-22 17:34:00', '2027-01-22 17:30:02')).toBe('closed');
        expect(at('2027-03-10 17:29:59', '2027-01-22 17:30:02')).toBe('closed');
    });
    it('and once after withdrawal ends', () => {
        expect(at('2027-03-10 17:30:01', '2027-01-22 17:30:02')).toBe('last');
        expect(at('2027-03-10 17:31:00', '2027-03-10 17:30:02')).toBe('closed');
    });
    it('gives up on a last download after two days', () => {
        expect(at('2027-01-24 17:31:00', '2027-01-22 17:29:30')).toBe('closed');
    });
    it('the site stops asking at the same dates', () => {
        const moving = (s: string) => placesMoving('826', almaty(s));
        expect([moving('2027-01-22 17:35:00'), moving('2027-01-22 17:41:00'), moving('2027-03-10 17:31:00'), moving('2027-03-10 17:41:00')]).toEqual([true, false, true, false]);
        expect(placesMoving('999', almaty('2027-06-01 00:00:00'))).toBe(true);
    });
});

describe('claimGapMs', () => {
    it('leaves room for cron calls a few seconds off', () => {
        expect(claimGapMs(GAPS.burst)).toBe(10_000);
        expect(claimGapMs(GAPS.active)).toBe(50_000);
        expect(claimGapMs(GAPS.day)).toBe(290_000);
        expect(claimGapMs(GAPS.night)).toBe(590_000);
    });
});

describe('registrarTime', () => {
    const now = Date.parse('2026-12-21T16:43:17Z');
    it('reads the file\'s Almaty time', () => {
        expect(registrarTime('2026-12-21 21:43:05', now)).toBe('2026-12-21T16:43:05.000Z');
        expect(registrarTime('2026-12-21 21:43', now)).toBe('2026-12-21T16:43:00.000Z');
    });
    it('refuses what is not such a time, or far off', () => {
        expect(registrarTime('', now)).toBeNull();
        expect(registrarTime('Spring 2027', now)).toBeNull();
        expect(registrarTime('2026-12-25 10:00:00', now)).toBeNull();
        expect(registrarTime('2026-12-01 10:00:00', now)).toBeNull();
    });
});

describe('quietCuts (Tide axis)', () => {
    const at = (s: string) => Date.parse(`${s.replace(' ', 'T')}:00+05:00`);
    const start = at('2026-12-22 08:00'), end = at('2027-01-22 17:30');

    it('cuts a quiet stretch of 7+ days, a day clear of the changes around it', () => {
        const cuts = quietCuts([at('2026-12-24 15:00'), at('2027-01-12 00:00')], start, end);
        expect(cuts[0]).toEqual([at('2026-12-25 22:00'), at('2027-01-10 08:00')]);
    });
    it('keeps anything shorter than 7 days', () => {
        expect(quietCuts([at('2026-12-24 15:00'), at('2026-12-30 15:00'), at('2027-01-05 15:00'), at('2027-01-11 15:00'), at('2027-01-17 15:00')], start, end)).toEqual([]);
    });
    it('treats the end as a change, so the last day stays', () => {
        const cuts = quietCuts([at('2027-01-10 12:00')], start, end);
        expect(cuts.at(-1)![1]).toBeLessThanOrEqual(end - 24 * 3600_000);
    });
    it('maps a cut to a narrow // on the axis', () => {
        const days = Array.from({ length: 32 }, (_, i) => new Date(Date.UTC(2026, 11, 22 + i)).toISOString().slice(0, 10));
        const full = daysScale(days);
        const cut = daysScale(days, 8, 22, .07, quietCuts([at('2026-12-24 15:00'), at('2027-01-12 00:00')], start, end));
        // Dec 25-Jan 10, and Jan 12 to the last day before the deadline.
        expect(cut.cuts).toHaveLength(2);
        const [a, b] = cut.cuts[0];
        expect(b - a).toBeLessThan(.05);
        // Times before the cut take more of the axis than without it.
        expect(cut.x(at('2026-12-24 15:00'))).toBeGreaterThan(full.x(at('2026-12-24 15:00')));
    });
});

describe('downloads at once, and lanes', () => {
    it('up to 7 during a burst, 3 otherwise', () => {
        expect(PILE_MAX).toBe(7);
        expect(maxDownloads('burst')).toBe(7);
        expect(maxDownloads('active')).toBe(3);
        expect(maxDownloads('night')).toBe(3);
    });
    it('a lane per 15 s, each called again only after a worker has died (150 s)', () => {
        const t = Date.UTC(2026, 11, 23, 4, 0, 0);
        const lanes = Array.from({ length: LANES }, (_, i) => laneAt(t + i * 15_000));
        expect(new Set(lanes).size).toBe(LANES);
        expect(laneAt(t + LANES * 15_000)).toBe(laneAt(t));
        expect(LANES * 15_000).toBeGreaterThan(150_000);
        expect(Math.min(...lanes)).toBe(1);
        expect(Math.max(...lanes)).toBe(LANES);
    });
});
