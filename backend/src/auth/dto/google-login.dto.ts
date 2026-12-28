import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class GoogleLoginDto {
  /** The ID token Google gave the app or dashboard. */
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  idToken!: string;

  /** Sent once, to connect Google to an account that already has a password. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;

  /** Create a member account if there is none. Only the app's sign-up screens send this. */
  @IsOptional()
  @IsBoolean()
  createAccount?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  joinCode?: string;
}
