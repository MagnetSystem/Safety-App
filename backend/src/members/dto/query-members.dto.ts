import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class QueryMembersDto extends PaginationDto {
  @IsOptional()
  @IsString()
  search?: string; // matches name, studentNumber, email, mobile

  /** NEEDED: only members under 18 who are waiting for a parent's permission. */
  @IsOptional()
  @IsIn(['NEEDED'])
  parentPermission?: 'NEEDED';

  /** Super Admin only — College Admins are always scoped to their own college. */
  @IsOptional()
  @IsUUID()
  collegeId?: string;
}
