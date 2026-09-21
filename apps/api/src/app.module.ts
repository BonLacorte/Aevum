import { Module } from '@nestjs/common';
import { AuthBoundaryModule } from './auth/auth-boundary.module';
import { DatabaseModule } from './database/database.module';
import { HealthController } from './health/health.controller';

@Module({
  imports: [AuthBoundaryModule, DatabaseModule],
  controllers: [HealthController],
})
export class AppModule {}
