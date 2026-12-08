import { Module } from '@nestjs/common';
import { CenterAdminController } from './center-admin.controller';
import { CenterAdminService } from './center-admin.service';
import { MailerService } from './mailer.service';

@Module({
  controllers: [CenterAdminController],
  providers: [CenterAdminService, MailerService],
  exports: [CenterAdminService],
})
export class CenterAdminModule {}
