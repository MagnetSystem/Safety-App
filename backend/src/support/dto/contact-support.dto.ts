import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class ContactSupportDto {
  @Transform(trim)
  @IsString()
  @MinLength(5, { message: 'Please write a little more so we can help.' })
  @MaxLength(4000, {
    message: 'Please keep your message under 4000 characters.',
  })
  message!: string;

  /** Set when someone reports a conversation. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(40)
  caseCode?: string;

  /** App version and phone type, to help find the problem. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  device?: string;
}
