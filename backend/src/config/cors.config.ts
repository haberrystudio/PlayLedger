import { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';

/** Build NestJS CORS options for the configured frontend origins. */
export function buildCorsOptions(allowedOrigins: readonly string[]): CorsOptions {
  return {
    origin: [...allowedOrigins],
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Accept',
      'X-Request-Id',
      'X-Operation-Id',
      'Idempotency-Key',
    ],
    exposedHeaders: ['X-Request-Id', 'X-Operation-Id'],
    credentials: true,
    maxAge: 86400,
  };
}
