import {
  Equals,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const PERMISSION_METHODS = [
  'SIGNED_FORM',
  'IN_PERSON',
  'PHONE',
  'EMAIL_OR_MESSAGE',
] as const;

export class GiveParentPermissionDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  parentName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(30)
  parentPhone?: string;

  /** How the parent told the organization. */
  @IsIn(PERMISSION_METHODS)
  method!: (typeof PERMISSION_METHODS)[number];

  /** The staff member's own statement that the parent agreed. */
  @Equals(true)
  confirmed!: boolean;
}

export class CorrectBirthDateDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth!: string;
}
