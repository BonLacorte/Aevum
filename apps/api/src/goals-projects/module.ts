import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { EnvironmentModule } from '../config/environment.module';
import { CursorService } from '../core/cursor.service';
import { IdempotencyService } from '../core/idempotency.service';
import { GoalController, ProjectController } from './controller';
import { GoalsProjectsService } from './service';
@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [GoalController, ProjectController],
  providers: [GoalsProjectsService, CursorService, IdempotencyService],
})
export class GoalsProjectsModule {}
