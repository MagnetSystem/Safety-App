import api from './api';

/** Trusted contacts: people alerted only when you press SOS. The API calls them "guardians". */
export interface TrustedContact {
  id: string;
  status: 'PENDING' | 'ACTIVE';
  createdAt: string;
  acceptedAt: string | null;
  expiresAt: string | null;
  name: string | null;
  email: string | null;
}
export interface ProtectedPerson { id: string; name: string; acceptedAt: string | null }
export interface ContactAlert {
  id: string;
  code: string;
  status: string;
  createdAt: string;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsAccuracy: number | null;
  lastLocationAt: string | null;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  reporterSafeAt: string | null;
  member: { name: string; mobile: string | null };
  organization: { name: string } | null;
  locations?: { lat: number; lng: number; createdAt: string }[];
}

export const MAX_TRUSTED_CONTACTS = 5;

export const getMyContacts = async () => (await api.get<TrustedContact[]>('/guardians/mine')).data;
export const inviteContact = async () =>
  (await api.post<{ id: string; code: string; expiresAt: string }>('/guardians/invite')).data;
export const removeContact = async (id: string) => (await api.delete(`/guardians/mine/${id}`)).data;
export const acceptInvite = async (code: string) =>
  (await api.post<{ id: string; member: { name: string } }>('/guardians/accept', { code })).data;
export const getPeopleIProtect = async () => (await api.get<ProtectedPerson[]>('/guardians/protecting')).data;
export const stopProtecting = async (id: string) => (await api.delete(`/guardians/protecting/${id}`)).data;
export const getContactAlerts = async () => (await api.get<ContactAlert[]>('/guardians/alerts')).data;
export const getContactAlert = async (id: string) => (await api.get<ContactAlert>(`/guardians/alerts/${id}`)).data;

export function inviteShareMessage(code: string) {
  return `I'd like you to be my trusted contact on Sayaa. If I ever press SOS, you'll get an alert with my location.\n\n1. Install Sayaa and create a free account\n2. Open Profile → People I protect\n3. Enter this code: ${code}\n\nThe code works once and expires in 7 days.`;
}
