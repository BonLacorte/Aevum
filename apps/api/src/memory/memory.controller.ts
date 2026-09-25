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
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiBody,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { DtoPipe, UuidPipe } from '../http/validation';
import { Problem } from '../http/problem';
import { PageQuery } from '../core/contracts';
import { MemoryService } from './memory.service';
import {
  MemoryCreate,
  MemoryCorrection,
  MemoryPatch,
  MemoryQuery,
  EmptyRetry,
} from './contracts';
const version = {
  name: 'X-Resource-Version',
  required: true,
  description:
    'Positive resource version. Missing/invalid 422; stale 409 after ownership.',
};
const key = {
  name: 'Idempotency-Key',
  required: true,
  description: 'Retained mutation key. Retired keys return 404.',
};
@ApiTags('Memories')
@Controller('memories')
export class MemoryController {
  constructor(@Inject(MemoryService) private service: MemoryService) {}
  @Get()
  @ApiOperation({
    summary: 'List owned Memories; active by default, updatedAt/id descending',
  })
  list(
    @Req() r: AuthenticatedRequest,
    @Query(new DtoPipe(MemoryQuery)) q: MemoryQuery,
  ) {
    return this.service.list(r.auth, q);
  }
  @Get(':id')
  @ApiOperation({ summary: 'Current owned Memory representation' })
  get(@Req() r: AuthenticatedRequest, @Param('id', new UuidPipe()) id: string) {
    return this.service.get(r.auth, id);
  }
  @Get(':id/versions')
  @ApiOperation({
    summary:
      'Immutable semantic history, newest first; privacy deletion may leave ordinal gaps',
  })
  versions(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Query(new DtoPipe(PageQuery)) q: PageQuery,
  ) {
    return this.service.versions(r.auth, id, q);
  }
  @Get(':id/versions/:versionId/provenance')
  provenance(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Param('versionId', new UuidPipe()) v: string,
    @Query(new DtoPipe(PageQuery)) q: PageQuery,
  ) {
    return this.service.provenance(r.auth, id, v, q);
  }
  @Post()
  @ApiHeader(key)
  @ApiBody({ type: MemoryCreate })
  create(
    @Req() r: AuthenticatedRequest,
    @Body(new DtoPipe(MemoryCreate)) body: MemoryCreate,
    @Headers('idempotency-key') k?: string,
  ) {
    return this.service.create(r.auth, body, k);
  }
  @Post(':id/corrections')
  @ApiHeader(key)
  @ApiHeader(version)
  @ApiBody({ type: MemoryCorrection })
  correct(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Body(new DtoPipe(MemoryCorrection)) body: MemoryCorrection,
    @Headers('idempotency-key') k?: string,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.correct(r.auth, id, body, k, v);
  }
  @Patch(':id')
  @ApiHeader(version)
  @ApiBody({ type: MemoryPatch })
  patch(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Body(new DtoPipe(MemoryPatch)) body: MemoryPatch,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.patch(r.auth, id, body, v);
  }
  @Delete(':id')
  @HttpCode(204)
  @ApiHeader(version)
  @ApiResponse({
    status: 204,
    description: 'Memory and dependent personal data permanently deleted',
  })
  remove(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.remove(r.auth, id, v);
  }
}
@ApiTags('Memory processing')
@Controller('messages')
export class MemoryProcessingController {
  constructor(@Inject(MemoryService) private service: MemoryService) {}
  @Get(':id/memory-processing')
  get(@Req() r: AuthenticatedRequest, @Param('id', new UuidPipe()) id: string) {
    return this.service.processing(r.auth, id);
  }
  @Post(':id/memory-processing/retry')
  @HttpCode(200)
  @ApiHeader(key)
  @ApiHeader(version)
  @ApiBody({ type: EmptyRetry })
  retry(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') k?: string,
    @Headers('x-resource-version') v?: string,
  ) {
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length
    )
      throw new Problem(
        422,
        'VALIDATION_FAILED',
        'An empty object is required.',
      );
    return this.service.retry(r.auth, id, k, v);
  }
}
