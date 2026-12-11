/** Roles the API issues at login. OWNER/ADMIN/STAFF run an organization; MEMBER is protected by one. */
export type AppRole = 'MEMBER' | 'GUARDIAN' | 'STAFF' | 'ADMIN' | 'OWNER' | 'SUPPORT';

const OPERATOR_RANK: Record<string, number> = { STAFF: 1, ADMIN: 2, OWNER: 3 };

/** True for anyone who works an organization's cases (gets the admin panel instead of member tabs). */
export function isOperator(role?: string | null): boolean {
  return !!role && role.toUpperCase() in OPERATOR_RANK;
}

/** Owners and admins manage members, the team and the join code; staff only work their cases. */
export function canManage(role?: string | null): boolean {
  return (OPERATOR_RANK[role?.toUpperCase() ?? ''] ?? 0) >= 2;
}

/** Only the owner can create other admins. */
export function isOwner(role?: string | null): boolean {
  return role?.toUpperCase() === 'OWNER';
}

export function roleLabel(role?: string | null): string {
  switch (role?.toUpperCase()) {
    case 'OWNER': return 'Owner';
    case 'ADMIN': return 'Admin';
    case 'STAFF': return 'Staff';
    case 'SUPPORT': return 'Support';
    default: return 'Member';
  }
}

/** Where a signed-in user lands. */
export function homeFor(role?: string | null): '/(admin)/home' | '/(tabs)/home' {
  return isOperator(role) ? '/(admin)/home' : '/(tabs)/home';
}

/** Where a case/report opens for this role. */
export function caseHref(role: string | null | undefined, id: string): string {
  return isOperator(role) ? `/admin/case/${id}` : `/reports/${id}`;
}
