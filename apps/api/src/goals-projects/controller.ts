import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBody, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { DtoPipe, UuidPipe } from '../http/validation';
import { PageQuery } from '../core/contracts';
import { GoalsProjectsService } from './service';
import {
  GoalCreate,
  GoalPatch,
  GoalQuery,
  ProjectCreate,
  ProjectPatch,
  ProjectQuery,
  RelationBodyPipe,
} from './contracts';
const versionHeader = {
  name: 'X-Resource-Version',
  required: true,
  description:
    'Positive current resource version; missing/invalid 422, stale 409 after ownership.',
};
const keyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: 'Creation replay key; retired keys return 404.',
};

@ApiTags('Goals')
@Controller('goals')
export class GoalController {
  constructor(
    @Inject(GoalsProjectsService) private service: GoalsProjectsService,
  ) {}
  @Get() list(
    @Req() r: AuthenticatedRequest,
    @Query(new DtoPipe(GoalQuery)) q: GoalQuery,
  ) {
    return this.service.listGoals(r.auth, q);
  }
  @Post()
  @ApiBody({ type: GoalCreate })
  @ApiHeader(keyHeader)
  create(
    @Req() r: AuthenticatedRequest,
    @Body(new DtoPipe(GoalCreate)) b: GoalCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.service.createGoal(r.auth, b, key);
  }
  @Get(':id') get(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
  ) {
    return this.service.getGoal(r.auth, id);
  }
  @Patch(':id')
  @ApiBody({ type: GoalPatch })
  @ApiHeader(versionHeader)
  patch(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Body(new DtoPipe(GoalPatch)) b: GoalPatch,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.patchGoal(r.auth, id, b, v);
  }
  @Delete(':id')
  @HttpCode(204)
  @ApiHeader(versionHeader)
  remove(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.removeGoal(r.auth, id, v);
  }
  @Get(':id/memories') related(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Query(new DtoPipe(PageQuery)) q: PageQuery,
  ) {
    return this.service.related(r.auth, 'goals', id, q);
  }
  @Put(':id/memories/:memoryId')
  @HttpCode(204)
  link(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Param('memoryId', new UuidPipe()) memoryId: string,
    @Body(new RelationBodyPipe()) _body: unknown,
  ) {
    void _body;
    return this.service.relation(r.auth, 'goals', id, memoryId, true);
  }
  @Delete(':id/memories/:memoryId')
  @HttpCode(204)
  unlink(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Param('memoryId', new UuidPipe()) memoryId: string,
    @Body(new RelationBodyPipe()) _body: unknown,
  ) {
    void _body;
    return this.service.relation(r.auth, 'goals', id, memoryId, false);
  }
}

@ApiTags('Projects')
@Controller('projects')
export class ProjectController {
  constructor(
    @Inject(GoalsProjectsService) private service: GoalsProjectsService,
  ) {}
  @Get() list(
    @Req() r: AuthenticatedRequest,
    @Query(new DtoPipe(ProjectQuery)) q: ProjectQuery,
  ) {
    return this.service.listProjects(r.auth, q);
  }
  @Post()
  @ApiBody({ type: ProjectCreate })
  @ApiHeader(keyHeader)
  create(
    @Req() r: AuthenticatedRequest,
    @Body(new DtoPipe(ProjectCreate)) b: ProjectCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.service.createProject(r.auth, b, key);
  }
  @Get(':id') get(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
  ) {
    return this.service.getProject(r.auth, id);
  }
  @Patch(':id')
  @ApiBody({ type: ProjectPatch })
  @ApiHeader(versionHeader)
  patch(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Body(new DtoPipe(ProjectPatch)) b: ProjectPatch,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.patchProject(r.auth, id, b, v);
  }
  @Delete(':id')
  @HttpCode(204)
  @ApiHeader(versionHeader)
  remove(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.removeProject(r.auth, id, v);
  }
  @Get(':id/memories') related(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Query(new DtoPipe(PageQuery)) q: PageQuery,
  ) {
    return this.service.related(r.auth, 'projects', id, q);
  }
  @Put(':id/memories/:memoryId')
  @HttpCode(204)
  link(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Param('memoryId', new UuidPipe()) memoryId: string,
    @Body(new RelationBodyPipe()) _body: unknown,
  ) {
    void _body;
    return this.service.relation(r.auth, 'projects', id, memoryId, true);
  }
  @Delete(':id/memories/:memoryId')
  @HttpCode(204)
  unlink(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Param('memoryId', new UuidPipe()) memoryId: string,
    @Body(new RelationBodyPipe()) _body: unknown,
  ) {
    void _body;
    return this.service.relation(r.auth, 'projects', id, memoryId, false);
  }
}
