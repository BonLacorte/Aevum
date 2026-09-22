import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SessionBoundaryGuard } from './session-boundary.guard';
import { DatabaseModule } from '../database/database.module';
import { EnvironmentModule } from '../config/environment.module';
import { ENVIRONMENT } from '../config/environment';
import { SessionService } from './session.service';
import { AuthController } from './auth.controller';
import {
  OidcService,
  OIDC_CONFIGURATION,
  googleConfiguration,
} from './oidc.service';

@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [AuthController],
  providers: [
    SessionService,
    OidcService,
    {
      provide: OIDC_CONFIGURATION,
      useFactory: googleConfiguration,
      inject: [ENVIRONMENT],
    },
    { provide: APP_GUARD, useClass: SessionBoundaryGuard },
  ],
})
export class AuthBoundaryModule {}
