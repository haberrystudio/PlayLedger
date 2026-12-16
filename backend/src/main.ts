import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { RequestContextInterceptor } from './common/interceptors/request-context.interceptor';
import { AppValidationPipe } from './common/pipes/app-validation.pipe';
import { buildCorsOptions } from './config/cors.config';
import { loadAppEnv } from './config/env.config';

async function bootstrap() {
  const env = loadAppEnv();
  const app = await NestFactory.create(AppModule);
  app.enableCors(buildCorsOptions(env.corsOrigins));
  app.enableShutdownHooks();
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(new AppValidationPipe());
  app.useGlobalInterceptors(app.get(RequestContextInterceptor));
  await app.listen(env.port, env.host);
}

bootstrap();
