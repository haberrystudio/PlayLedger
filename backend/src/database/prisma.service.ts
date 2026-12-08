import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit() {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await this.$connect();
        return;
      } catch (err) {
        this.logger.warn(
          `Prisma initial connect attempt ${attempt}/3 failed: ${err instanceof Error ? err.message : String(err)}`,
        );
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    }
    this.logger.warn('Proceeding with lazy Prisma connection on first query.');
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }
}
