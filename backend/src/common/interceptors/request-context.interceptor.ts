import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Observable, tap } from 'rxjs';
import { MetricsService } from '../metrics/metrics.service';

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HttpAccess');

  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<
      Record<string, any> & {
        headers: Record<string, string | string[] | undefined>;
        method: string;
        url: string;
      }
    >();
    const res = http.getResponse<{
      setHeader: (name: string, val: string) => void;
      statusCode: number;
    }>();

    const rawReqId = req.headers['x-request-id'];
    const rawOpId = req.headers['x-operation-id'] ?? req.headers['idempotency-key'];
    const requestId =
      typeof rawReqId === 'string' && rawReqId.trim() ? rawReqId.trim().slice(0, 64) : randomUUID();
    const operationId =
      typeof rawOpId === 'string' && rawOpId.trim() ? rawOpId.trim().slice(0, 96) : undefined;

    req.requestId = requestId;
    if (operationId) req.operationId = operationId;

    res.setHeader('x-request-id', requestId);
    if (operationId) res.setHeader('x-operation-id', operationId);

    const started = Date.now();
    const routeKey = `${req.method} ${req.route?.path || req.url.split('?')[0]}`;

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - started;
          this.metrics.recordHttpRequest(routeKey, durationMs, res.statusCode || 200);
          if (durationMs >= 200 || req.method !== 'GET') {
            this.logger.log(
              JSON.stringify({
                event: 'http.request',
                requestId,
                operationId: operationId ?? null,
                method: req.method,
                path: routeKey,
                statusCode: res.statusCode || 200,
                durationMs,
              }),
            );
          }
        },
        error: (err: any) => {
          const durationMs = Date.now() - started;
          const status = typeof err?.getStatus === 'function' ? err.getStatus() : 500;
          this.metrics.recordHttpRequest(routeKey, durationMs, status);
          this.logger.warn(
            JSON.stringify({
              event: 'http.request.failed',
              requestId,
              operationId: operationId ?? null,
              method: req.method,
              path: routeKey,
              statusCode: status,
              durationMs,
              errorType: err?.constructor?.name || 'Error',
            }),
          );
        },
      }),
    );
  }
}
