import 'dotenv/config';
import { Module } from '@nestjs/common';
import { ENVIRONMENT, readEnvironment } from './environment';

@Module({
  providers: [
    { provide: ENVIRONMENT, useFactory: () => readEnvironment(process.env) },
  ],
  exports: [ENVIRONMENT],
})
export class EnvironmentModule {}
