import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SessionBoundaryGuard } from './session-boundary.guard';

@Module({
  providers: [{ provide: APP_GUARD, useClass: SessionBoundaryGuard }],
})
export class AuthBoundaryModule {}
