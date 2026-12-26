import { Module } from '@nestjs/common';
import { OnboardingModule } from '../onboarding/onboarding.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { SecurityController } from './security.controller';

@Module({
  imports: [UsersModule, OnboardingModule],
  controllers: [AuthController, SecurityController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
