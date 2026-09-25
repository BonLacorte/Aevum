import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CursorService } from '../core/cursor.service';
import { IdempotencyService } from '../core/idempotency.service';
import { EnvironmentModule } from '../config/environment.module';
import { MemoryService } from './memory.service';
import {
  MemoryController,
  MemoryProcessingController,
} from './memory.controller';
import { MEMORY_ENV, readMemoryEnvironment } from './config';
import {
  MEMORY_EXTRACTION_PROVIDER,
  MEMORY_RECONCILIATION_PROVIDER,
  OpenAIMemoryProvider,
} from './provider';
import { MemoryWorker } from './worker';
@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [MemoryController, MemoryProcessingController],
  providers: [
    MemoryService,
    MemoryWorker,
    CursorService,
    IdempotencyService,
    {
      provide: MEMORY_ENV,
      useFactory: () => readMemoryEnvironment(process.env),
    },
    OpenAIMemoryProvider,
    { provide: MEMORY_EXTRACTION_PROVIDER, useExisting: OpenAIMemoryProvider },
    {
      provide: MEMORY_RECONCILIATION_PROVIDER,
      useExisting: OpenAIMemoryProvider,
    },
  ],
  exports: [MemoryWorker, MEMORY_ENV],
})
export class MemoryModule {}
