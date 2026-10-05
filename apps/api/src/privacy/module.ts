import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { EnvironmentModule } from '../config/environment.module';
import { PrivacyController } from './controller';
import { PrivacyService } from './service';
import { ExportService } from './export.service';
import { PRIVACY_ENV, readPrivacyEnvironment } from './config';
@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [PrivacyController],
  providers: [
    PrivacyService,
    ExportService,
    {
      provide: PRIVACY_ENV,
      useFactory: () => readPrivacyEnvironment(process.env),
    },
  ],
})
export class PrivacyModule {}
