export type ReportType = 'EMERGENCY' | 'NORMAL' | 'ANONYMOUS';

export type ComplaintStatus =
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'INVESTIGATING'
  | 'MORE_INFO_REQUESTED'
  | 'RESOLVED'
  | 'CLOSED';

export type IncidentCategoryEnum =
  | 'PHYSICAL_RAGGING'
  | 'VERBAL_ABUSE'
  | 'MENTAL_HARASSMENT'
  | 'THREAT'
  | 'HOSTEL_RAGGING'
  | 'CLASSROOM_RAGGING'
  | 'CYBER_BULLYING'
  | 'MONEY_EXTORTION'
  | 'SEXUAL_HARASSMENT'
  | 'OTHER';

export const CATEGORY_OPTIONS: IncidentCategoryEnum[] = [
  'PHYSICAL_RAGGING',
  'VERBAL_ABUSE',
  'MENTAL_HARASSMENT',
  'THREAT',
  'HOSTEL_RAGGING',
  'CLASSROOM_RAGGING',
  'CYBER_BULLYING',
  'MONEY_EXTORTION',
  'SEXUAL_HARASSMENT',
  'OTHER',
];

export interface TimelineStep {
  id: string;
  status: ComplaintStatus;
  note: string | null;
  createdAt: string;
}

export interface EvidenceItem {
  id: string;
  type: EvidenceType;
  fileName: string;
  mimeType?: string | null;
  sizeBytes?: number | null;
  createdAt: string;
  downloadUrl?: string;
}

export interface Report {
  id: string;
  code: string;
  type: ReportType;
  category: IncidentCategoryEnum;
  description: string;
  status: ComplaintStatus;
  createdAt: string;
  location?: string | null;
  incidentDate?: string | null;
  resolutionReport?: string | null;
  /** SOS only: who said "I'm on it", and when. */
  acknowledgedAt?: string | null;
  acknowledgedByName?: string | null;
  /** SOS only: last live-location fix from the reporter's phone. */
  lastLocationAt?: string | null;
  timeline: TimelineStep[];
  evidence?: EvidenceItem[];
}

export type EvidenceType = 'IMAGE' | 'VIDEO' | 'AUDIO' | 'DOCUMENT';

export interface StudentProfile {
  id: string;
  name: string;
  memberNumber?: string | null;
  studentNumber: string | null;
  department: string | null;
  course: string | null;
  semester: string | null;
  year: number | null;
  isHosteler: boolean | null;
  mobile: string | null;
  bloodGroup: string | null;
  allergies: string | null;
  medicalConditions: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  organizationId?: string | null;
  organization?: {
    id: string;
    name: string;
    code: string;
    industry?: string;
    settings?: {
      profileFieldDefs?: ProfileFieldDef[];
      features?: { reporting?: boolean; departmentsEnabled?: boolean };
    };
    organizationType?: {
      slug: string;
      label: string;
      blurb?: string;
      memberFields?: ProfileFieldDef[];
    } | null;
  };
  college?: { id: string; name: string; code: string };
  user?: { id: string; email: string };
  profile?: Record<string, unknown>;
  dateOfBirth?: string | null;
  /** Worked out by the server from the date of birth. Missing on older servers. */
  parentPermission?: ParentPermission;
}

export type ParentPermission = 'AGE_UNKNOWN' | 'NOT_NEEDED' | 'NEEDED' | 'GIVEN';

export interface ProfileFieldDef {
  key: string;
  label: string;
  type: string;
  group: string;
  required?: boolean;
  options?: string[];
  help?: string;
  memberColumn?: boolean;
}

export const WORKFLOW_STATUSES: ComplaintStatus[] = [
  'SUBMITTED',
  'UNDER_REVIEW',
  'INVESTIGATING',
  'MORE_INFO_REQUESTED',
  'RESOLVED',
  'CLOSED',
];

export function statusLabel(status: ComplaintStatus): string {
  return status
    .toLowerCase()
    .split('_')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}

export function categoryLabel(category: IncidentCategoryEnum): string {
  return category
    .toLowerCase()
    .split('_')
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(' ');
}
