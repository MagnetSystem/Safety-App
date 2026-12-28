import { Platform } from 'react-native';
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from '@react-native-google-signin/google-signin';

/** The *Web* client ID, on Android too: it is who the token is made for, and the server checks it. */
const WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || '';

/** Android only for now. iPhone needs its own client ID, and Apple then also wants "Sign in with Apple". */
export const googleSignInAvailable = Platform.OS === 'android' && WEB_CLIENT_ID.length > 0;

/** Opens Google's account picker. Returns null if the person closes it. */
export async function getGoogleIdToken(): Promise<string | null> {
  GoogleSignin.configure({ webClientId: WEB_CLIENT_ID });
  try {
    await GoogleSignin.hasPlayServices();
    // Google remembers the last account, which is wrong on a shared phone. Always let people choose.
    await GoogleSignin.signOut().catch(() => {});
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return null;
    if (!response.data.idToken) throw new Error('no token');
    return response.data.idToken;
  } catch (failure) {
    if (isErrorWithCode(failure)) {
      if (failure.code === statusCodes.SIGN_IN_CANCELLED || failure.code === statusCodes.IN_PROGRESS) return null;
      if (failure.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        throw new Error('Google sign-in needs Google Play services. Please use your email and password.');
      }
    }
    // The real reason is a setup or network problem that only shows up in the device log.
    console.warn('Google sign-in failed', failure);
    throw new Error('Could not reach Google. Check your internet, or use your email and password.');
  }
}
