import { Linking } from 'react-native';
import { SUPPORT_EMAIL, TERMS_URL } from '../constants/legal';

/** Starts an email to Sayaa support. Without a mail app, or a support address, it opens the contact details instead. */
export async function emailSupport(subject: string, body = '') {
  if (SUPPORT_EMAIL) {
    try {
      await Linking.openURL(`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`);
      return;
    } catch { /* no mail app */ }
  }
  await Linking.openURL(`${TERMS_URL}#contact`).catch(() => {});
}
