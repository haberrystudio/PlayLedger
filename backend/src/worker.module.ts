import { Module } from '@nestjs/common';
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './database/prisma.module';
import { AuditModule } from './modules/audit/audit.module';
import { OutboxWorkerService } from './worker.service';

@Module({
  imports: [AppConfigModule, PrismaModule, AuditModule],
  providers: [OutboxWorkerService],
  exports: [OutboxWorkerService],
})
export class WorkerModule {}
