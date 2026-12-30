import api from './api';

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string; role: string; organizationId: string | null; collegeId: string | null };
}

export const login = async (email: string, password: string) => {
  const { data } = await api.post<LoginResponse>('/auth/login', { email, password });
  return data;
};

export interface GoogleLoginInput {
  idToken: string;
  /** Needed once, to connect Google to an account that already has a password. */
  password?: string;
  createAccount?: boolean;
  joinCode?: string;
  /** YYYY-MM-DD, needed with createAccount. */
  dateOfBirth?: string;
}

export const loginWithGoogle = async (input: GoogleLoginInput) => {
  const { data } = await api.post<LoginResponse>('/auth/google', input);
  return data;
};

export interface RegisterMemberInput {
  email: string;
  password: string;
  name: string;
  /** YYYY-MM-DD */
  dateOfBirth: string;
  joinCode?: string;
  mobile?: string;
  collegeId?: string;
  studentNumber?: string;
  department?: string;
  course?: string;
  year?: number;
}

export type RegisterStudentInput = RegisterMemberInput;

export const registerMember = async (input: RegisterMemberInput) => {
  const { data } = await api.post<LoginResponse>('/auth/register/member', {
    email: input.email,
    password: input.password,
    name: input.name,
    joinCode: input.joinCode,
    mobile: input.mobile,
    dateOfBirth: input.dateOfBirth,
  });
  return data;
};

export const registerStudent = registerMember;

export const getMe = async () => {
  const { data } = await api.get('/auth/me');
  return data;
};

export const recordConsent = async (version: string) => {
  await api.post('/auth/consent', { version });
};

export const forgotPassword = async (email: string) => {
  const { data } = await api.post<{ message: string }>('/auth/forgot-password', { email });
  return data;
};

export const resetPassword = async (token: string, newPassword: string) => {
  const { data } = await api.post<{ message: string }>('/auth/reset-password', { token, newPassword });
  return data;
};

export const changePassword = async (currentPassword: string, newPassword: string) => {
  const { data } = await api.patch<{ success: boolean }>('/auth/change-password', {
    currentPassword,
    newPassword,
  });
  return data;
};
