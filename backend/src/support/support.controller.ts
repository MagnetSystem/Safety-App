import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ContactSupportDto } from './dto/contact-support.dto';
import { SupportService } from './support.service';

@Controller('support')
export class SupportController {
  constructor(private readonly support: SupportService) {}

  /** Any signed-in person can write to Sayaa support. */
  @HttpCode(HttpStatus.OK)
  @Post('contact')
  contact(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: ContactSupportDto,
  ) {
    return this.support.contact(user, dto);
  }
}
