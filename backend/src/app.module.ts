import { DesktopController } from './modules/desktop/desktop.controller';
import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { CommonModule } from './common/common.module';
import { AppConfigModule } from './config/config.module';
import { PrismaModule } from './database/prisma.module';
import { AccessModule } from './modules/access/access.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthModule } from './modules/auth/auth.module';
import { BillingModule } from './modules/billing/billing.module';
import { BookingsModule } from './modules/bookings/bookings.module';
import { BusinessesModule } from './modules/businesses/businesses.module';
import { CentersModule } from './modules/centers/centers.module';
import { ExpensesModule } from './modules/expenses/expenses.module';
import { FloorPlansModule } from './modules/floor-plans/floor-plans.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { OnboardingModule } from './modules/onboarding/onboarding.module';
import { PlatformModule } from './modules/platform/platform.module';
import { PlayersModule } from './modules/players/players.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { ReportsModule } from './modules/reports/reports.module';
import { SessionsModule } from './modules/sessions/sessions.module';
import { ShiftsModule } from './modules/shifts/shifts.module';
import { StationsModule } from './modules/stations/stations.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { TeamModule } from './modules/team/team.module';
import { UsersModule } from './modules/users/users.module';

@Module({
  imports: [
    AppConfigModule,
    PrismaModule,
    CommonModule,
    AuditModule,
    AccessModule,
    UsersModule,
    AuthModule,
    OnboardingModule,
    SubscriptionsModule,
    PlatformModule,
    BusinessesModule,
    CentersModule,
    TeamModule,
    StationsModule,
    FloorPlansModule,
    PricingModule,
    SessionsModule,
    BookingsModule,
    BillingModule,
    InventoryModule,
    PlayersModule,
    ShiftsModule,
    ExpensesModule,
    ReportsModule,
  ],
  controllers: [AppController, DesktopController],
  providers: [AppService],
})
export class AppModule {}
