import { IsString, MaxLength } from 'class-validator';

export class DeleteOrganizationDto {
  /** The organization's name, typed by hand, so nobody deletes the wrong one. */
  @IsString()
  @MaxLength(300)
  confirmName!: string;
}
