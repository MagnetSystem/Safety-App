import api from './api';
import type { Paginated, Report, ComplaintStatus, Evidence } from '../types/report';

export interface QueryComplaintsParams {
  page?: number;
  pageSize?: number;
  status?: ComplaintStatus;
  search?: string;
  assignedToUserId?: string;
  organizationId?: string;
}

export const getReports = async (params: QueryComplaintsParams = {}) => {
  const { data } = await api.get<Paginated<Report>>('/incidents', { params });
  return data;
};

export const getReportById = async (id: string) => {
  const { data } = await api.get<Report>(`/incidents/${id}`);
  return data;
};

export const updateReportStatus = async (id: string, status: ComplaintStatus, note?: string, resolutionReport?: string) => {
  const { data } = await api.patch<Report>(`/incidents/${id}/status`, { status, note, resolutionReport });
  return data;
};

export const assignCommittee = async (id: string, assignedToUserId: string) => {
  const { data } = await api.patch<Report>(`/incidents/${id}/assign`, { assignedToUserId });
  return data;
};

export const getEvidence = async (complaintId: string) => {
  const { data } = await api.get<Evidence[]>(`/incidents/${complaintId}/evidence`);
  return data;
};

// Include the retired role only to render existing message history.
export type MessageAuthorRole = "MEMBER" | "GUARDIAN" | "STAFF" | "ADMIN" | "OWNER" | "SUPPORT";

export interface ComplaintMessage {
  id: string;
  body: string;
  authorRole: MessageAuthorRole;
  authorId: string | null;
  createdAt: string;
}

export const isReporterMessage = (authorRole: MessageAuthorRole) =>
  authorRole === "MEMBER" || authorRole === "GUARDIAN";

export const getMessages = async (complaintId: string) => {
  const { data } = await api.get<ComplaintMessage[]>(`/incidents/${complaintId}/messages`);
  return data;
};

export const postMessage = async (complaintId: string, body: string) => {
  const { data } = await api.post<ComplaintMessage>(`/incidents/${complaintId}/messages`, { body });
  return data;
};
