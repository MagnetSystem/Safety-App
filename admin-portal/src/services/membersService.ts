import api from './api';
import type { Paginated } from '../types/report';
import type { Member, PermissionMethod } from '../types/organization';

export interface QueryMembersParams {
  page?: number;
  pageSize?: number;
  search?: string;
  /** NEEDED: only members under 18 waiting for a parent's permission. */
  parentPermission?: 'NEEDED';
  organizationId?: string;
  collegeId?: string;
}

export const getMembers = async (params: QueryMembersParams = {}) => {
  const { data } = await api.get<Paginated<Member>>('/members', { params });
  return data;
};

export const getMemberById = async (id: string) => {
  const { data } = await api.get<Member>(`/members/${id}`);
  return data;
};

export const giveParentPermission = async (
  id: string,
  input: { parentName: string; parentPhone?: string; method: PermissionMethod; confirmed: true },
) => {
  const { data } = await api.post<Member>(`/members/${id}/parent-permission`, input);
  return data;
};

export const withdrawParentPermission = async (id: string) => {
  const { data } = await api.delete<Member>(`/members/${id}/parent-permission`);
  return data;
};

export const correctBirthDate = async (id: string, dateOfBirth: string) => {
  const { data } = await api.patch<Member>(`/members/${id}/date-of-birth`, { dateOfBirth });
  return data;
};

export const resetMemberPassword = async (id: string, newPassword: string) => {
  const { data } = await api.patch(`/members/${id}/reset-password`, { newPassword });
  return data;
};
