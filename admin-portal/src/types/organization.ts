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

export interface OrgSettings {
  categories?: string[];
  features?: { bulkSignup?: boolean; reporting?: boolean; departmentsEnabled?: boolean };
  profileFields?: string[];
  profileFieldDefs?: ProfileFieldDef[];
  defaultDepartments?: { name: string; slug: string; description: string }[];
}

export interface Member {
  id: string;
  name: string;
  memberNumber?: string | null;
  studentNumber?: string | null;
  department: string | null;
  course: string | null;
  semester?: string | null;
  year: number | null;
  section: string | null;
  isHosteler: boolean | null;
  mobile: string | null;
  dateOfBirth?: string | null;
  /** Worked out by the server from the date of birth. */
  parentPermission?: 'AGE_UNKNOWN' | 'NOT_NEEDED' | 'NEEDED' | 'GIVEN';
  guardianName?: string | null;
  guardianPhone?: string | null;
  parentPermissionAt?: string | null;
  parentPermissionMethod?: string | null;
  parentPermissionByName?: string | null;
  gender?: string | null;
  bloodGroup: string | null;
  medicalConditions?: string | null;
  allergies?: string | null;
  disability?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  permanentAddress?: string | null;
  hostelAddress?: string | null;
  hostelRoomNumber?: string | null;
  profile?: Record<string, unknown> | null;
  organizationId?: string | null;
  collegeId?: string;
  organization?: {
    id: string;
    name: string;
    code: string;
    industry?: string;
    settings?: OrgSettings | null;
    organizationType?: { slug: string; label: string; memberFields?: ProfileFieldDef[] } | null;
  };
  college?: { id: string; name: string; code: string };
  user?: { id: string; email: string; isActive: boolean; createdAt: string };
}

export type PermissionMethod = 'SIGNED_FORM' | 'IN_PERSON' | 'PHONE' | 'EMAIL_OR_MESSAGE';

export interface Organization {
  id: string;
  name: string;
  code: string;
  industry?: string;
  joinCode?: string;
  organizationType?: { id: string; slug: string; label: string; memberFields?: ProfileFieldDef[] } | null;
  address: string | null;
  state: string | null;
  district: string | null;
  contactName?: string | null;
  principal?: string | null;
  phone: string | null;
  email: string | null;
  status: 'ACTIVE' | 'SUSPENDED';
  settings?: OrgSettings | null;
  createdAt: string;
  _count?: { members?: number; staff?: number; incidents?: number; students?: number; admins?: number; complaints?: number };
}

export type OrgRole = 'OWNER' | 'ADMIN' | 'STAFF';

export interface StaffMember {
  id: string;
  name: string;
  phone: string | null;
  orgRole?: OrgRole;
  organizationId?: string;
  collegeId?: string;
  organization?: { id: string; name: string; code: string };
  college?: { id: string; name: string; code: string };
  user: { id: string; email: string; isActive: boolean; createdAt: string; role?: string };
  departments?: { department: { id: string; name: string; slug: string } }[];
}

/** @deprecated Use Member */
export type Student = Member;
/** @deprecated Use Organization */
export type College = Organization;
/** @deprecated Use StaffMember */
export type CollegeAdmin = StaffMember;
