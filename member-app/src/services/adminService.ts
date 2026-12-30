import api from './api';
import type { ComplaintStatus, EvidenceItem, IncidentCategoryEnum, ParentPermission, ReportType, TimelineStep } from '../types';

/** API calls used by the organization (Owner / Admin / Staff) side of the app. */

export interface Paginated<T> { items: T[]; total: number; page: number; pageSize: number }

export type CasePriority = 'CRITICAL' | 'HIGH' | 'NORMAL' | 'LOW';

export interface Case {
  id: string;
  code: string;
  type: ReportType;
  category: IncidentCategoryEnum;
  status: ComplaintStatus;
  priority: CasePriority;
  description: string;
  location: string | null;
  incidentDate: string | null;
  suspectedStudents?: string | null;
  witnesses?: string | null;
  gpsLat: number | null;
  gpsLng: number | null;
  isAnonymous: boolean;
  reporterLabel?: string | null;
  member?: { id: string; name: string; memberNumber: string | null; mobile?: string | null } | null;
  assignedTo?: { id: string; email: string; role?: string } | null;
  department?: { id: string; name: string } | null;
  resolutionReport: string | null;
  /** SOS only: who said "I'm on it", and when. */
  acknowledgedAt?: string | null;
  acknowledgedByName?: string | null;
  /** SOS only: last live-location fix from the reporter's phone. */
  lastLocationAt?: string | null;
  evidence?: EvidenceItem[];
  timeline?: TimelineStep[];
  createdAt: string;
  updatedAt: string;
}

export interface OrgDashboard {
  todayReports: number;
  emergencyReports: number;
  pending: number;
  investigating: number;
  resolved: number;
}

export interface MyOrganization {
  id: string;
  name: string;
  code: string;
  joinCode?: string;
  industry?: string;
  organizationType?: { slug: string; label: string } | null;
  phone?: string | null;
  email?: string | null;
  _count?: { members?: number; staff?: number; incidents?: number };
}

export interface OrgMember {
  id: string;
  name: string;
  memberNumber?: string | null;
  department?: string | null;
  mobile?: string | null;
  bloodGroup?: string | null;
  medicalConditions?: string | null;
  allergies?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  dateOfBirth?: string | null;
  parentPermission?: ParentPermission;
  guardianName?: string | null;
  guardianPhone?: string | null;
  parentPermissionAt?: string | null;
  parentPermissionMethod?: string | null;
  parentPermissionByName?: string | null;
  user?: { id: string; email: string; isActive: boolean; createdAt: string };
}

export type PermissionMethod = 'SIGNED_FORM' | 'IN_PERSON' | 'PHONE' | 'EMAIL_OR_MESSAGE';
export const PERMISSION_METHODS: { value: PermissionMethod; label: string }[] = [
  { value: 'SIGNED_FORM', label: 'Signed form' },
  { value: 'IN_PERSON', label: 'In person' },
  { value: 'PHONE', label: 'Phone call' },
  { value: 'EMAIL_OR_MESSAGE', label: 'Email or message' },
];

export interface TeamMember {
  id: string;
  name: string;
  phone: string | null;
  orgRole?: 'OWNER' | 'ADMIN' | 'STAFF';
  user: { id: string; email: string; isActive: boolean; createdAt: string };
}

export interface MeResponse {
  id: string;
  email: string;
  role: string;
  orgStaff: { id: string; name: string; phone: string | null; orgRole: string; organization: { id: string; name: string } } | null;
}

export const getMeDetails = async () => (await api.get<MeResponse>('/auth/me')).data;

export const getDashboard = async () => (await api.get<OrgDashboard>('/dashboard/staff')).data;

export const getCases = async (params: { page?: number; pageSize?: number; status?: ComplaintStatus; search?: string } = {}) =>
  (await api.get<Paginated<Case>>('/incidents', { params })).data;
export const getCase = async (id: string) => (await api.get<Case>(`/incidents/${id}`)).data;
export const updateCaseStatus = async (id: string, status: ComplaintStatus, note?: string, resolutionReport?: string) =>
  (await api.patch<Case>(`/incidents/${id}/status`, { status, note, resolutionReport })).data;
export const assignCase = async (id: string, assignedToUserId: string) =>
  (await api.patch<Case>(`/incidents/${id}/assign`, { assignedToUserId })).data;

export const getMyOrganization = async () => (await api.get<MyOrganization>('/organizations/me')).data;
export const getJoinCode = async () => (await api.get<{ id: string; joinCode: string }>('/organizations/me/join-code')).data;
export const rotateJoinCode = async () => (await api.post<{ id: string; joinCode: string }>('/organizations/me/join-code')).data;

export const getOrgMembers = async (params: { page?: number; pageSize?: number; search?: string; parentPermission?: 'NEEDED' } = {}) =>
  (await api.get<Paginated<OrgMember>>('/members', { params })).data;
export const getOrgMember = async (id: string) => (await api.get<OrgMember>(`/members/${id}`)).data;
export const giveParentPermission = async (id: string, input: { parentName: string; parentPhone?: string; method: PermissionMethod; confirmed: true }) =>
  (await api.post<OrgMember>(`/members/${id}/parent-permission`, input)).data;
export const withdrawParentPermission = async (id: string) =>
  (await api.delete<OrgMember>(`/members/${id}/parent-permission`)).data;

export const getTeam = async (params: { page?: number; pageSize?: number } = {}) =>
  (await api.get<Paginated<TeamMember>>('/staff', { params })).data;
export const createTeamMember = async (input: { name: string; email: string; password: string; phone?: string; orgRole: 'ADMIN' | 'STAFF' }) =>
  (await api.post<TeamMember>('/staff', input)).data;
export const resetTeamMemberPassword = async (id: string, newPassword: string) =>
  (await api.patch<{ success: boolean }>(`/staff/${id}/reset-password`, { newPassword })).data;
export const updateMyStaffProfile = async (input: { name?: string; phone?: string }) =>
  (await api.patch<MeResponse>('/auth/me', input)).data;
export interface TrailPoint { lat: number; lng: number; accuracy: number | null; createdAt: string }
export const acknowledgeSos = async (id: string) =>
  (await api.patch<{ acknowledgedAt: string; acknowledgedByName: string; alreadyAcknowledged: boolean }>(`/incidents/${id}/acknowledge`)).data;
export const getSosTrail = async (id: string) => (await api.get<TrailPoint[]>(`/incidents/${id}/locations`)).data;
export const setTeamMemberActive = async (id: string, active: boolean) =>
  (await api.patch<TeamMember>(`/staff/${id}/${active ? 'activate' : 'deactivate'}`)).data;

export interface IndustryOption { id: string; label: string; blurb: string }
export const getIndustryCatalog = async () => (await api.get<IndustryOption[]>('/catalog/industries')).data;

export interface RegisterOrganizationInput {
  organizationName: string;
  industry?: string;
  ownerName: string;
  ownerEmail: string;
  ownerPassword: string;
  ownerPhone?: string;
}
export const registerOrganization = async (input: RegisterOrganizationInput) =>
  (await api.post<{ accessToken: string; refreshToken: string; user: { id: string; email: string; role: string; organizationId: string | null; collegeId: string | null } }>('/auth/register/organization', input)).data;

/** A link that opens the app's join screen with the code filled in. */
export function inviteLink(joinCode: string) {
  return `studentapp://join?code=${encodeURIComponent(joinCode)}`;
}

export function inviteMessage(orgName: string, joinCode: string) {
  return `You're invited to join ${orgName} on Sayaa, our safety app.\n\n1. Install Sayaa\n2. Choose "My organization invited me"\n3. Enter the join code: ${joinCode}\n\nOr tap: ${inviteLink(joinCode)}`;
}

export function errorMessage(err: unknown, fallback: string): string {
  const msg = (err as { response?: { data?: { message?: unknown } } })?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join('\n');
  return typeof msg === 'string' ? msg : fallback;
}
