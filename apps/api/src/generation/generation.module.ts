import { Module } from '@nestjs/common';
import { EnvironmentModule } from '../config/environment.module';
import { DatabaseModule } from '../database/database.module';
import { IdempotencyService } from '../core/idempotency.service';
import { AI_PROVIDER } from './ai-provider';
import { OpenAIProvider } from './openai-provider';
import {
  AI_RUNTIME,
  generationRuntime,
  GenerationService,
} from './generation.service';
import { GenerationController } from './generation.controller';

@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [GenerationController],
  providers: [
    GenerationService,
    IdempotencyService,
    { provide: AI_PROVIDER, useClass: OpenAIProvider },
    { provide: AI_RUNTIME, useValue: generationRuntime },
  ],
  exports: [GenerationService],
})
export class GenerationModule {}
