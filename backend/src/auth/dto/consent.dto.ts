import { Matches } from 'class-validator';

export class ConsentDto {
  /** The date of the privacy policy and terms the person agreed to, such as 2026-12-29. */
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  version!: string;
}
