import { describe, it, expect } from 'vitest';
import { addDays, addMonthsKeepingDay, dayOfMonth, daysBetween, isLastDayOfMonth } from '../tools/dates';

describe('addDays', () => {
  it('crosses a month end and a year end', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('counts February 29 in a leap year only', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('daysBetween', () => {
  it('counts whole days, and is negative when `to` is earlier', () => {
    expect(daysBetween('2026-01-01', '2026-01-31')).toBe(30);
    expect(daysBetween('2026-01-31', '2026-01-01')).toBe(-30);
    expect(daysBetween('2026-03-15', '2026-03-15')).toBe(0);
  });

  it('counts across a leap day and a year end', () => {
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
  });
});

describe('dayOfMonth', () => {
  it('reads the day from an ISO date', () => {
    expect(dayOfMonth('2026-03-09')).toBe(9);
    expect(dayOfMonth('2026-12-31')).toBe(31);
  });
});

describe('isLastDayOfMonth', () => {
  it('knows the end of February in a leap year', () => {
    expect(isLastDayOfMonth('2028-02-28')).toBe(false);
    expect(isLastDayOfMonth('2028-02-29')).toBe(true);
    expect(isLastDayOfMonth('2026-02-28')).toBe(true);
  });

  it('handles 30- and 31-day months', () => {
    expect(isLastDayOfMonth('2026-04-30')).toBe(true);
    expect(isLastDayOfMonth('2026-05-30')).toBe(false);
    expect(isLastDayOfMonth('2026-12-31')).toBe(true);
  });
});

describe('addMonthsKeepingDay', () => {
  it('lands on the last day when the target month is shorter', () => {
    expect(addMonthsKeepingDay('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsKeepingDay('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonthsKeepingDay('2026-03-31', 1)).toBe('2026-04-30');
  });

  it('uses the optional `day` instead of the day of `date`', () => {
    expect(addMonthsKeepingDay('2026-02-28', 1, 31)).toBe('2026-03-31');
    expect(addMonthsKeepingDay('2026-02-28', 2, 31)).toBe('2026-04-30');
  });

  it('goes backwards across a year boundary', () => {
    expect(addMonthsKeepingDay('2026-01-15', -1)).toBe('2025-12-15');
    expect(addMonthsKeepingDay('2026-03-31', -1)).toBe('2026-02-28');
  });

  it('moves whole years, clamping February 29', () => {
    expect(addMonthsKeepingDay('2026-11-15', 14)).toBe('2028-01-15');
    expect(addMonthsKeepingDay('2028-02-29', 12)).toBe('2029-02-28');
  });
});
