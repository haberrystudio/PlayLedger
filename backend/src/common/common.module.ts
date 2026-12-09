import { Global, Module } from '@nestjs/common';
import { IdempotencyService } from './idempotency/idempotency.service';
import { RequestContextInterceptor } from './interceptors/request-context.interceptor';
import { MetricsService } from './metrics/metrics.service';
import { OutboxService } from './outbox/outbox.service';

@Global()
@Module({
  providers: [
    MetricsService,
    IdempotencyService,
    OutboxService,
    RequestContextInterceptor,
  ],
  exports: [
    MetricsService,
    IdempotencyService,
    OutboxService,
    RequestContextInterceptor,
  ],
})
export class CommonModule {}
