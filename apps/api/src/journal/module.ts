import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { EnvironmentModule } from '../config/environment.module';
import { MemoryModule } from '../memory/memory.module';
import { CursorService } from '../core/cursor.service';
import { IdempotencyService } from '../core/idempotency.service';
import { JournalService } from './service';
import { JournalController } from './controller';
@Module({
  imports: [DatabaseModule, EnvironmentModule, MemoryModule],
  providers: [JournalService, CursorService, IdempotencyService],
  controllers: [JournalController],
})
export class JournalModule {}
