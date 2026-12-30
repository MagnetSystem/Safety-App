import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  birthDateLimit,
  isUnder,
  parentPermission,
  parseBirthDate,
  requireMinimumAge,
} from './age';

const day = (value: string) => new Date(`${value}T00:00:00Z`);
const yearsAgo = (years: number, extraDays = 0) => {
  const limit = birthDateLimit(years);
  return new Date(limit.getTime() + extraDays * 24 * 60 * 60 * 1000);
};

describe('age rules', () => {
  it('counts the birthday itself, by the date in India', () => {
    // 19:00 UTC on the 29th is already the 30th in India.
    const now = new Date('2026-12-29T19:00:00Z');
    expect(isUnder(18, day('2008-12-30'), now)).toBe(false);
    expect(isUnder(18, day('2008-12-31'), now)).toBe(true);
    expect(
      isUnder(18, day('2008-12-30'), new Date('2026-12-29T18:00:00Z')),
    ).toBe(true);
  });

  it('refuses dates that cannot be a birthday', () => {
    for (const value of ['2010-02-30', '2999-01-01', '1850-01-01', 'nonsense'])
      expect(() => parseBirthDate(value)).toThrow(BadRequestException);
    expect(parseBirthDate('2010-05-14')).toEqual(day('2010-05-14'));
  });

  it('lets people in from their 13th birthday, without naming the age', () => {
    expect(() => requireMinimumAge(yearsAgo(13))).not.toThrow();
    let error: unknown;
    try {
      requireMinimumAge(yearsAgo(13, 1));
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(ForbiddenException);
    const body = (error as ForbiddenException).getResponse() as {
      code: string;
      message: string;
    };
    expect(body.code).toBe('TOO_YOUNG');
    expect(body.message).not.toMatch(/\b13\b/);
  });

  it('works out whether permission is needed, and stops asking at 18', () => {
    const at = new Date();
    expect(
      parentPermission({ dateOfBirth: null, parentPermissionAt: null }),
    ).toBe('AGE_UNKNOWN');
    expect(
      parentPermission({ dateOfBirth: yearsAgo(15), parentPermissionAt: null }),
    ).toBe('NEEDED');
    expect(
      parentPermission({ dateOfBirth: yearsAgo(15), parentPermissionAt: at }),
    ).toBe('GIVEN');
    expect(
      parentPermission({ dateOfBirth: yearsAgo(18), parentPermissionAt: null }),
    ).toBe('NOT_NEEDED');
  });
});
