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
import { ApiBody, ApiHeader, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { DtoPipe, UuidPipe } from '../http/validation';
import { PageQuery } from '../core/contracts';
import { RelationBodyPipe } from '../goals-projects/contracts';
import { JournalCreate, JournalPatch, JournalQuery } from './contracts';
import { JournalService } from './service';
const versionHeader = {
  name: 'X-Resource-Version',
  required: true,
  description:
    'Current resource version; 422 missing/invalid, 409 stale after ownership.',
};
const keyHeader = { name: 'Idempotency-Key', required: true };
@ApiTags('Journal')
@Controller('journal-entries')
export class JournalController {
  constructor(@Inject(JournalService) private service: JournalService) {}
  @Get() list(
    @Req() r: AuthenticatedRequest,
    @Query(new DtoPipe(JournalQuery)) q: JournalQuery,
  ) {
    return this.service.list(r.auth, q);
  }
  @Post()
  @ApiBody({ type: JournalCreate })
  @ApiHeader(keyHeader)
  create(
    @Req() r: AuthenticatedRequest,
    @Body(new DtoPipe(JournalCreate)) b: JournalCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.service.create(r.auth, b, key);
  }
  @Get(':id') get(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
  ) {
    return this.service.get(r.auth, id);
  }
  @Patch(':id')
  @ApiBody({ type: JournalPatch })
  @ApiHeader(versionHeader)
  patch(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Body(new DtoPipe(JournalPatch)) b: JournalPatch,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.patch(r.auth, id, b, v);
  }
  @Delete(':id')
  @HttpCode(204)
  @ApiHeader(versionHeader)
  remove(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Headers('x-resource-version') v?: string,
  ) {
    return this.service.remove(r.auth, id, v);
  }
  @Get(':id/versions') versions(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Query(new DtoPipe(PageQuery)) q: PageQuery,
  ) {
    return this.service.versions(r.auth, id, q);
  }
  @Get(':id/versions/:versionId') historical(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Param('versionId', new UuidPipe()) v: string,
  ) {
    return this.service.historical(r.auth, id, v);
  }
  @Get(':id/memory-processing') processing(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
  ) {
    return this.service.processing(r.auth, id);
  }
  @Post(':id/versions/:versionId/memory-processing/retry')
  @HttpCode(200)
  @ApiHeader(keyHeader)
  @ApiHeader({
    ...versionHeader,
    description:
      'Current processing resource version (not Journal entry version).',
  })
  retry(
    @Req() r: AuthenticatedRequest,
    @Param('id', new UuidPipe()) id: string,
    @Param('versionId', new UuidPipe()) vId: string,
    @Body(new RelationBodyPipe()) body: unknown,
    @Headers('idempotency-key') key?: string,
    @Headers('x-resource-version') v?: string,
  ) {
    void body;
    return this.service.retry(r.auth, id, vId, key, v);
  }
}
