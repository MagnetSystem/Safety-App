/** Public pages and contact details. Set in .env, and used on every screen that asks for an account. */
export const POLICY_SITE = (process.env.EXPO_PUBLIC_POLICY_SITE || 'https://admin.sayaa.in').replace(/\/$/, '');

export const PRIVACY_URL = `${POLICY_SITE}/privacy`;
export const TERMS_URL = `${POLICY_SITE}/terms`;
export const DELETE_ACCOUNT_URL = `${POLICY_SITE}/delete-account`;
/** The date of the last important change to the privacy policy or terms. Changing it asks everyone to agree again. */
export const POLICY_VERSION = '2026-12-30';
export const SUPPORT_EMAIL = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '';
