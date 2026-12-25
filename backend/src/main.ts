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
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  // The API only serves JSON, so these headers are safe on every response.
  app.disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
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
