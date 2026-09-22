import { Module } from '@nestjs/common';
import { EnvironmentModule } from '../config/environment.module';
import { PrismaService } from './prisma.service';
import { UnitOfWork } from './unit-of-work';

@Module({
  imports: [EnvironmentModule],
  providers: [PrismaService, UnitOfWork],
  exports: [PrismaService, UnitOfWork],
})
export class DatabaseModule {}
