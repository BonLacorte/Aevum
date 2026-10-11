import { Global, Module } from '@nestjs/common';
import { EnvironmentModule } from '../config/environment.module';
import { LifecycleCoordinator } from './coordinator';
@Global()
@Module({
  imports: [EnvironmentModule],
  providers: [LifecycleCoordinator],
  exports: [LifecycleCoordinator],
})
export class LifecycleModule {}
