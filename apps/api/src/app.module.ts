import { Module } from '@nestjs/common';
import { AuthBoundaryModule } from './auth/auth-boundary.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';
import { CoreModule } from './core/core.module';

@Module({
  imports: [AuthBoundaryModule, DatabaseModule, CoreModule],
  controllers: [HealthController],
})
export class AppModule {}
