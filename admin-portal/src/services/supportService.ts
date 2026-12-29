import api from './api';

export const contactSupport = async (message: string) => {
  const { data } = await api.post<{ message: string }>('/support/contact', { message, device: 'Admin portal' });
  return data;
};
