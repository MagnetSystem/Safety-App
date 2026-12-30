import { BadRequestException, ForbiddenException } from '@nestjs/common';

export const MIN_AGE = 13;
export const ADULT_AGE = 18;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Birthdays start at midnight in India, where Sayaa is used. */
const INDIA_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** Someone born after this date has not turned `years` yet. */
export function birthDateLimit(years: number, now = new Date()): Date {
  const today = new Date(now.getTime() + INDIA_OFFSET_MS);
  return new Date(
    Date.UTC(
      today.getUTCFullYear() - years,
      today.getUTCMonth(),
      today.getUTCDate(),
    ),
  );
}

export function isUnder(
  years: number,
  dateOfBirth: Date,
  now = new Date(),
): boolean {
  return dateOfBirth.getTime() > birthDateLimit(years, now).getTime();
}

/** Reads a calendar date (YYYY-MM-DD) and refuses dates that cannot be a birthday. */
export function parseBirthDate(value: string): Date {
  const day = value.slice(0, 10);
  const date = new Date(`${day}T00:00:00Z`);
  const real =
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === day;
  if (
    !real ||
    date.getTime() > Date.now() + DAY_MS ||
    date.getTime() < birthDateLimit(120).getTime()
  ) {
    throw new BadRequestException('Enter your real date of birth.');
  }
  return date;
}

/** For everyone, wherever a date of birth comes in. */
export function requireMinimumAge(dateOfBirth: Date): void {
  if (isUnder(MIN_AGE, dateOfBirth)) {
    throw new ForbiddenException({
      code: 'TOO_YOUNG',
      message:
        'Sorry, you can’t use Sayaa right now. If you need help, call 112 or Childline on 1098.',
    });
  }
}

export type ParentPermission =
  'AGE_UNKNOWN' | 'NOT_NEEDED' | 'NEEDED' | 'GIVEN';

export function parentPermission(member: {
  dateOfBirth: Date | null;
  parentPermissionAt: Date | null;
}): ParentPermission {
  if (!member.dateOfBirth) return 'AGE_UNKNOWN';
  if (!isUnder(ADULT_AGE, member.dateOfBirth)) return 'NOT_NEEDED';
  return member.parentPermissionAt ? 'GIVEN' : 'NEEDED';
}
