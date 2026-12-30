import { IsEmail, IsOptional, IsString, Matches, MinLength } from 'class-validator';

export class RegisterMemberDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @MinLength(2)
  name!: string;

  /** Optional. Standalone members can use SOS without joining an org. */
  @IsOptional()
  @IsString()
  joinCode?: string;

  @IsOptional()
  @IsString()
  mobile?: string;

  /** Needed to sign up. Optional here only so that older apps get a clear message. */
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth?: string;
}
