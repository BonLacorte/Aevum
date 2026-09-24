import { Module } from '@nestjs/common';
import { AuthBoundaryModule } from './auth/auth-boundary.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { CoreModule } from './core/core.module';
import { GenerationModule } from './generation/generation.module';

@Module({
  imports: [AuthBoundaryModule, DatabaseModule, CoreModule, GenerationModule],
  controllers: [HealthController],
})
export class AppModule {}
