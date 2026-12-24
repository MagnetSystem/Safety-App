/** Public pages and contact details. Set in .env, and used on every screen that asks for an account. */
const POLICY_SITE = (process.env.EXPO_PUBLIC_POLICY_SITE || 'https://safety-app.developer-f85.workers.dev').replace(/\/$/, '');

export const PRIVACY_URL = `${POLICY_SITE}/privacy`;
export const TERMS_URL = `${POLICY_SITE}/terms`;
export const DELETE_ACCOUNT_URL = `${POLICY_SITE}/delete-account`;
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '';
