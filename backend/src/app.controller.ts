import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { OutboxService } from './common/outbox/outbox.service';
import { PrismaService } from './database/prisma.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  async getHealth() {
    const outboxStats = await this.outbox.getBacklogStats().catch(() => null);
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
      databasePool: this.prisma.getPoolHealth(),
      outbox: outboxStats,
    };
  }
}
