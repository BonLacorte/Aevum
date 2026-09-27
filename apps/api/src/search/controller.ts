import {
  Controller,
  Get,
  Header,
  Inject,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { DtoPipe } from '../http/validation';
import { SearchQuery, SearchResponseDto } from './contracts';
import { PublicSearchService } from './public-search';
@ApiTags('Search')
@Controller('search')
export class SearchController {
  constructor(
    @Inject(PublicSearchService) private service: PublicSearchService,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: SearchResponseDto })
  async search(
    @Req() request: AuthenticatedRequest,
    @Query(new DtoPipe(SearchQuery)) query: SearchQuery,
    @Res({ passthrough: true }) response: Response,
  ) {
    const abort = new AbortController();
    const close = () => {
      if (!response.writableFinished) abort.abort();
    };
    response.on('close', close);
    try {
      return await this.service.search(request.auth, query, abort.signal);
    } finally {
      response.off('close', close);
    }
  }
}
