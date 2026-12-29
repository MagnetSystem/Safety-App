import { vi, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import ResetPassword from '../src/pages/auth/ResetPassword';
import SupportPanel from '../src/pages/settings/SupportPanel';
import { resetPassword } from '../src/services/authService';
import { contactSupport } from '../src/services/supportService';
vi.mock('../src/services/authService', () => ({ resetPassword: vi.fn() }));
vi.mock('../src/services/supportService', () => ({ contactSupport: vi.fn() }));
vi.mock('../src/context/auth', () => ({ useAuth: () => ({ user: { email: 'a@example.test' } }) }));

beforeEach(() => vi.resetAllMocks());

it.each([
  ['&from=app', 'Open the Sayaa app', 'studentapp://login'],
  ['', 'Sign in', '/login'],
])('after a reset (link ending "%s") offers "%s"', async (ending, label, href) => {
  vi.mocked(resetPassword).mockResolvedValue({ message: 'ok' });
  render(<MemoryRouter initialEntries={[`/reset-password?token=abc${ending}`]}><ResetPassword /></MemoryRouter>);
  await userEvent.type(screen.getByPlaceholderText('At least 8 characters'), 'new-password');
  await userEvent.type(screen.getByPlaceholderText('Re-enter password'), 'new-password');
  await userEvent.click(screen.getByRole('button', { name: 'Reset password' }));
  expect(await screen.findByText('Password updated')).toBeInTheDocument();
  expect(resetPassword).toHaveBeenCalledWith('abc', 'new-password');
  expect(screen.getByRole('link', { name: label })).toHaveAttribute('href', href);
});

it('sends a support message, and keeps the text if sending fails', async () => {
  vi.mocked(contactSupport).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ message: 'ok' });
  render(<QueryClientProvider client={new QueryClient()}><SupportPanel /></QueryClientProvider>);
  const box = screen.getByLabelText('Your message');
  await userEvent.type(box, 'I need help');
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('not sent');
  expect(box).toHaveValue('I need help');
  await userEvent.click(screen.getByRole('button', { name: 'Send message' }));
  expect(await screen.findByRole('status')).toHaveTextContent('Message sent');
  expect(box).toHaveValue('');
});
