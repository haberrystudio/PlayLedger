import { Global, Injectable, Module } from '@nestjs/common';
import { AppEnvConfig, loadAppEnv } from './env.config';

@Injectable()
export class AppConfigService {
  readonly env: AppEnvConfig = loadAppEnv();

  get<K extends keyof AppEnvConfig>(key: K): AppEnvConfig[K] {
    return this.env[key];
  }
}

@Global()
@Module({
  providers: [AppConfigService],
  exports: [AppConfigService],
})
export class AppConfigModule {}
