import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { EnvironmentModule } from '../config/environment.module';
import {
  ConversationController,
  MessageController,
  UserController,
} from './core.controller';
import { CoreService } from './core.service';
import { CursorService } from './cursor.service';
import { IdempotencyService } from './idempotency.service';
import { MemoryModule } from '../memory/memory.module';
@Module({
  imports: [DatabaseModule, EnvironmentModule, MemoryModule],
  controllers: [UserController, ConversationController, MessageController],
  providers: [CoreService, CursorService, IdempotencyService],
})
export class CoreModule {}
