import { vi, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from '../src/context/AuthContext';
import Login from '../src/pages/auth/Login';
import { getMe, loginUser, type MeResponse } from '../src/services/authService';
vi.mock('../src/services/authService', () => ({ getMe: vi.fn(), loginUser: vi.fn(), loginWithGoogle: vi.fn() }));

const signedInAs = (role: string) => {
  vi.mocked(loginUser).mockResolvedValue({ accessToken: 'a', refreshToken: 'r', user: { id: 'u1', email: 'a@example.test', role, organizationId: null, collegeId: null } } as Awaited<ReturnType<typeof loginUser>>);
  vi.mocked(getMe).mockResolvedValue({ id: 'u1', email: 'a@example.test', role, isActive: true, createdAt: '', member: null, collegeAdmin: null, orgStaff: null } as unknown as MeResponse);
};
const refused = (status: number, message: string) => {
  const response = { status, data: { message } } as AxiosResponse;
  vi.mocked(loginUser).mockRejectedValue(new AxiosError('failed', undefined, undefined, undefined, response));
};
async function signIn() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><AuthProvider>
      <MemoryRouter initialEntries={['/login']}><Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<p>Organization home</p>} />
        <Route path="/super-admin" element={<p>Support home</p>} />
      </Routes></MemoryRouter>
    </AuthProvider></QueryClientProvider>,
  );
  await userEvent.type(screen.getByLabelText('Email address'), 'a@example.test');
  await userEvent.type(screen.getByLabelText('Password'), 'password');
  await userEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}
beforeEach(() => { vi.resetAllMocks(); localStorage.clear(); sessionStorage.clear(); });

it.each([['OWNER', 'Organization home'], ['SUPPORT', 'Support home']])('takes %s to its own pages from the one login', async (role, home) => {
  signedInAs(role);
  await signIn();
  expect(await screen.findByText(home)).toBeInTheDocument();
});
it('tells a member to use the app', async () => {
  signedInAs('MEMBER');
  await signIn();
  expect(await screen.findByRole('alert')).toHaveTextContent('Members use the Sayaa app');
});
it.each([
  [401, 'Unauthorized', 'Invalid email or password'],
  [429, 'Too many wrong passwords. Try again in 5 minutes.', 'Try again in 5 minutes'],
])('explains a refused sign-in (%s)', async (status, message, shown) => {
  refused(status, message);
  await signIn();
  expect(await screen.findByRole('alert')).toHaveTextContent(shown);
});
it('says when the server cannot be reached', async () => {
  vi.mocked(loginUser).mockRejectedValue(new AxiosError('Network Error'));
  await signIn();
  expect(await screen.findByRole('alert')).toHaveTextContent('Check your internet');
});
