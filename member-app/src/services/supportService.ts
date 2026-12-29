import api from './api';

export const contactSupport = async (input: { message: string; caseCode?: string; device?: string }) => {
  const { data } = await api.post<{ message: string }>('/support/contact', input);
  return data;
};
