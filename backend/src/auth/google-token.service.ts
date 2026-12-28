import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';

export interface GoogleProfile {
  googleId: string;
  email: string;
  name: string;
}

/** Checks that an ID token really came from Google, and was made for Sayaa. */
@Injectable()
export class GoogleTokenService {
  private readonly client = new OAuth2Client();
  private readonly audience: string[];

  constructor(config: ConfigService) {
    this.audience = (config.get<string>('GOOGLE_CLIENT_IDS') ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }

  async verify(idToken: string): Promise<GoogleProfile> {
    // Without an audience the library would accept tokens made for any other app.
    if (this.audience.length === 0) {
      throw new ServiceUnavailableException(
        'Google sign-in is not available yet. Please use your email and password.',
      );
    }
    const payload = await this.client
      .verifyIdToken({ idToken, audience: this.audience })
      .then((ticket) => ticket.getPayload())
      .catch(() => undefined);
    if (!payload?.sub || !payload.email || !payload.email_verified) {
      throw new UnauthorizedException(
        'Google could not confirm this account. Please try again.',
      );
    }
    const email = payload.email.toLowerCase();
    return {
      googleId: payload.sub,
      email,
      name: payload.name?.trim() || email.split('@')[0],
    };
  }
}
