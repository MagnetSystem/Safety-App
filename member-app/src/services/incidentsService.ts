import api from './api';
import type { AxiosRequestConfig } from 'axios';
import type { Report, ReportType, IncidentCategoryEnum } from '../types';

interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface QueryReportsParams {
  page?: number;
  pageSize?: number;
}

export const getReports = async (params: QueryReportsParams = {}) => {
  const { data } = await api.get<Paginated<Report>>('/incidents', { params });
  return data;
};

export const getReportById = async (id: string) => {
  const { data } = await api.get<Report>(`/incidents/${id}`);
  return data;
};

export interface CreateComplaintInput {
  requestId?: string;
  type: ReportType;
  category: IncidentCategoryEnum;
  description: string;
  location?: string;
  incidentDate?: string;
  suspectedStudents?: string;
  witnesses?: string;
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  deviceInfo?: string;
}

export const createComplaint = async (input: CreateComplaintInput, config?: AxiosRequestConfig) => {
  const { data } = await api.post<Report>('/incidents', input, config);
  return data;
};

// Include the retired role only to render existing message history.
export type MessageAuthorRole = 'MEMBER' | 'GUARDIAN' | 'STAFF' | 'ADMIN' | 'OWNER' | 'SUPPORT';

export interface ComplaintMessage {
  id: string;
  body: string;
  authorRole: MessageAuthorRole;
  authorId: string | null;
  createdAt: string;
}

export const isReporterMessage = (authorRole: MessageAuthorRole) =>
  authorRole === 'MEMBER' || authorRole === 'GUARDIAN';

export const getMessages = async (complaintId: string) => {
  const { data } = await api.get<ComplaintMessage[]>(`/incidents/${complaintId}/messages`);
  return data;
};

/** "I'm safe now" on an SOS: stops escalation and live location, and tells trusted contacts. */
export const markSosSafe = async (id: string) =>
  (await api.patch<{ reporterSafeAt: string; alreadySafe: boolean }>(`/incidents/${id}/safe`)).data;

export const postMessage = async (complaintId: string, body: string) => {
  const { data } = await api.post<ComplaintMessage>(`/incidents/${complaintId}/messages`, { body });
  return data;
};
