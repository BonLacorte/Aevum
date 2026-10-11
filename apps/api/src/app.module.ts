import { Module } from '@nestjs/common';
import { LifecycleModule } from './lifecycle/module';
import { PrivacyModule } from './privacy/module';
import { JournalModule } from './journal/module';
import { GoalsProjectsModule } from './goals-projects/module';
import { AuthBoundaryModule } from './auth/auth-boundary.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { CoreModule } from './core/core.module';
import { GenerationModule } from './generation/generation.module';
import { SearchModule } from './search/search.module';
import { SurfacesModule } from './surfaces/module';

@Module({
  imports: [
    LifecycleModule,
    PrivacyModule,
    JournalModule,
    SurfacesModule,
    GoalsProjectsModule,
    AuthBoundaryModule,
    DatabaseModule,
    CoreModule,
    GenerationModule,
    SearchModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
