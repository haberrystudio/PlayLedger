import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service';
import { CenterAuthGuard, PlatformAuthGuard } from './guards/access.guard';

@Global()
@Module({
  providers: [AccessService, CenterAuthGuard, PlatformAuthGuard],
  exports: [AccessService, CenterAuthGuard, PlatformAuthGuard],
})
export class AccessModule {}
