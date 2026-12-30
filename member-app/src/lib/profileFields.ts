import type { ProfileFieldDef, StudentProfile } from '../types';
import { waitsForParent } from './age';

/** Everyone gives this, whatever their organization asks for: people under 18 need a parent's permission. */
const BIRTH_DATE_FIELD: ProfileFieldDef = { key: 'dateOfBirth', label: 'Date of birth', type: 'date', group: 'identity', required: true };

/** Used when a member has no organization (or its field defs haven't loaded) — the bare minimum for Emergency SOS. */
export const FALLBACK_PROFILE_FIELDS: ProfileFieldDef[] = [
  { key: 'mobile', label: 'Mobile number', type: 'tel', group: 'identity', required: true },
  { key: 'emergencyContactName', label: 'Emergency contact name', type: 'text', group: 'emergency', required: true },
  { key: 'emergencyContactPhone', label: 'Emergency contact phone', type: 'tel', group: 'emergency', required: true },
];

/**
 * The field set a member is expected to fill, resolved the same way for every screen that renders or
 * checks it. An org's own `settings.profileFieldDefs` (its customized copy, editable by the owner from
 * Settings) takes priority over the shared `organizationType.memberFields` template, so a customization
 * actually takes effect instead of being silently overridden by the template.
 */
export function resolveMemberFields(
  profile: Pick<StudentProfile, 'organization'>,
): ProfileFieldDef[] {
  const defs =
    profile.organization?.settings?.profileFieldDefs ??
    profile.organization?.organizationType?.memberFields ??
    FALLBACK_PROFILE_FIELDS;
  const usable = defs.filter((f) => f.key !== 'name' && f.key !== 'dateOfBirth');
  return [BIRTH_DATE_FIELD, ...(usable.length ? usable : FALLBACK_PROFILE_FIELDS)];
}

/** Medical details of someone under 18 are asked for only after a parent has agreed. */
export function withoutMedical(fields: ProfileFieldDef[], waiting: boolean): ProfileFieldDef[] {
  return waiting ? fields.filter((f) => f.group !== 'medical') : fields;
}

/** True once every required field for this member's organization has a value (column or profile blob). */
export function isProfileComplete(profile: StudentProfile): boolean {
  const fields = withoutMedical(resolveMemberFields(profile), waitsForParent(profile));
  const values = valuesFromProfile(fields, profile as unknown as Record<string, unknown>);
  return fields.every((f) => !f.required || values[f.key].trim().length > 0);
}

/**
 * Columns the backend stores directly on the member row (see UpdateMemberProfileDto).
 * Anything else goes into the free-form `profile` JSON blob instead.
 */
export const PROFILE_COLUMN_KEYS = new Set([
  'name', 'mobile', 'dateOfBirth', 'gender', 'studentNumber',
  'department', 'course', 'semester', 'year', 'section', 'isHosteler',
  'hostelAddress', 'hostelRoomNumber', 'permanentAddress',
  'emergencyContactName', 'emergencyContactPhone', 'bloodGroup',
  'medicalConditions', 'allergies', 'disability',
]);

/** The backend requires an ISO 8601 date (YYYY-MM-DD) — anything else is rejected. */
function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Convert a date entered as DD/MM/YYYY to the API's calendar date format. */
export function dayFirstDateToIso(value: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const iso = `${match[3]}-${match[2]}-${match[1]}`;
  return isValidIsoDate(iso) ? iso : null;
}

/** Display stored ISO dates, including API timestamps, as DD/MM/YYYY. */
export function formatDayFirstDate(value: string): string {
  const iso = value.slice(0, 10);
  if (!isValidIsoDate(iso)) return value;
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
}

/** As the user types digits, auto-inserts slashes so the result is always DD/MM/YYYY. */
export function maskDayFirstDate(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join('/');
}

export function fieldHint(field: ProfileFieldDef): string | undefined {
  if (field.help) return field.help;
  switch (field.type) {
    case 'date':
      return 'Format: DD/MM/YYYY, e.g. 14/05/2003';
    case 'tel':
      return 'Numbers only, e.g. 9876543210';
    case 'email':
      return 'e.g. name@example.com';
    default:
      return undefined;
  }
}

/** Reads each field's current value off a profile object, checking the direct column first, then the `profile` JSON blob. Dates come back as DD/MM/YYYY, ready to show or edit. */
export function valuesFromProfile(fields: ProfileFieldDef[], profile: Record<string, unknown>): Record<string, string> {
  const next: Record<string, string> = {};
  const extra = (profile.profile as Record<string, unknown> | undefined) ?? {};
  for (const f of fields) {
    const raw = profile[f.key] ?? extra[f.key] ?? '';
    let value = raw === true ? 'true' : raw === false ? 'false' : String(raw ?? '');
    if (f.type === 'date' && value) value = formatDayFirstDate(value);
    next[f.key] = value;
  }
  return next;
}

/**
 * Splits form values into the backend's direct-column patch and its free-form `profile` blob,
 * mapping the industry-specific `memberNumber` field onto the real `studentNumber` column
 * and DD/MM/YYYY dates onto the ISO format the API expects.
 */
export function buildProfilePatch(fields: ProfileFieldDef[], values: Record<string, string>) {
  const columnPatch: Record<string, unknown> = {};
  const profile: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = (values[f.key] ?? '').trim();
    let parsed: unknown = raw;
    if (f.type === 'number') parsed = raw ? Number(raw) : undefined;
    if (f.type === 'boolean') parsed = raw === 'true' || raw === '1';
    // The API validates dates as ISO strings and rejects "", so a blank optional date is left out.
    if (f.type === 'date') parsed = raw ? dayFirstDateToIso(raw) ?? raw : undefined;
    if (f.key === 'memberNumber') {
      columnPatch.studentNumber = raw;
    } else if (PROFILE_COLUMN_KEYS.has(f.key)) {
      columnPatch[f.key] = parsed;
    } else {
      profile[f.key] = parsed;
    }
  }
  return { columnPatch, profile };
}
