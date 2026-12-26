import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { RequestContextInterceptor } from './common/interceptors/request-context.interceptor';
import { AppValidationPipe } from './common/pipes/app-validation.pipe';
import { buildCorsOptions } from './config/cors.config';
import { loadAppEnv } from './config/env.config';


async function bootstrap() {
  const env = loadAppEnv();
  if (process.env.NODE_ENV === 'production') {
    if ((process.env.AUTH_HMAC_SECRET?.trim().length ?? 0) < 32) {
      throw new Error('Set AUTH_HMAC_SECRET to a random secret of at least 32 characters.');
    }
    if (!/^[a-f0-9]{64}$/i.test(process.env.IDENTITY_KEY?.trim() || '')) {
      throw new Error('Set IDENTITY_KEY to 32 random bytes in hex.');
    }
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // Only trust X-Forwarded-* headers when explicitly configured behind a reverse proxy.
  const trustProxy = process.env.TRUST_PROXY?.trim();
  if (trustProxy === 'true' || trustProxy === '1') {
    app.set('trust proxy', 1);
  } else if (trustProxy && /^\d+$/.test(trustProxy)) {
    app.set('trust proxy', Number(trustProxy));
  } else {
    app.set('trust proxy', false);
  }
  // The API only serves JSON, so these headers are safe on every response.
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader(
        'Strict-Transport-Security',
        'max-age=15552000; includeSubDomains',
      );
    }
    next();
  });
  app.enableCors(buildCorsOptions(env.corsOrigins));
  app.enableShutdownHooks();
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(new AppValidationPipe());
  app.useGlobalInterceptors(app.get(RequestContextInterceptor));
  await app.listen(env.port, env.host);
}

bootstrap();
