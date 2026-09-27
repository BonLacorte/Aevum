import {
  Controller,
  Get,
  Header,
  Inject,
  Module,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { DatabaseModule } from '../database/database.module';
import { EnvironmentModule } from '../config/environment.module';
import { CursorService } from '../core/cursor.service';
import { PageQuery } from '../core/contracts';
import { DtoPipe } from '../http/validation';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { SurfacesService } from './service';
import { TodayDto, TimelineDto } from './contracts';
@ApiTags('Today and Timeline')
@Controller()
export class SurfacesController {
  constructor(@Inject(SurfacesService) private service: SurfacesService) {}
  @Get('today')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: TodayDto })
  today(@Req() req: AuthenticatedRequest) {
    return this.service.today(req.auth);
  }
  @Get('timeline')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: TimelineDto })
  timeline(
    @Req() req: AuthenticatedRequest,
    @Query(new DtoPipe(PageQuery)) q: PageQuery,
  ) {
    return this.service.timeline(req.auth, q);
  }
}
@Module({
  imports: [DatabaseModule, EnvironmentModule],
  controllers: [SurfacesController],
  providers: [SurfacesService, CursorService],
})
export class SurfacesModule {}
