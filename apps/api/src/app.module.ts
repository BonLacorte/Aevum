import { Module } from '@nestjs/common';
import { GoalsProjectsModule } from './goals-projects/module';
import { AuthBoundaryModule } from './auth/auth-boundary.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { CoreModule } from './core/core.module';
import { GenerationModule } from './generation/generation.module';
import { SearchModule } from './search/search.module';

@Module({
  imports: [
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
