import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { SuperAdminController } from './super-admin/super-admin.controller';
import { SuperAdminService } from './super-admin/super-admin.service';
import { Database } from './super-admin/database';
import { DatabaseModule } from './database/database.module';
import { CenterAdminModule } from './center-admin/center-admin.module';

@Module({
  imports: [DatabaseModule, CenterAdminModule],
  controllers: [AppController, SuperAdminController],
  providers: [AppService, Database, SuperAdminService],
})
export class AppModule {}
