import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { UsersModule } from '../users/users.module';
import { MailerService } from './mailer.service';
import { OnboardingController } from './onboarding.controller';
import { OnboardingService } from './onboarding.service';

@Module({
  imports: [UsersModule, SubscriptionsModule],
  controllers: [OnboardingController],
  providers: [OnboardingService, MailerService],
  exports: [OnboardingService, MailerService],
})
export class OnboardingModule {}
