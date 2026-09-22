import {
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiPropertyOptional,
  ApiTags,
  ApiQuery,
  ApiResponse,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import type { Response } from 'express';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { DtoPipe } from '../http/validation';
import type { AuthenticatedRequest } from './auth-context';
import { OidcService } from './oidc.service';
import { Public } from './public.decorator';
import { SessionService } from './session.service';

class LoginQuery {
  @ApiPropertyOptional({ type: String })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  timezone?: string;
  @ApiPropertyOptional({ type: String })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  locale?: string;
}
@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    @Inject(OidcService) private readonly oidc: OidcService,
    @Inject(SessionService) private readonly sessions: SessionService,
    @Inject(ENVIRONMENT) private readonly env: Environment,
  ) {}
  @Public()
  @Get('google')
  @ApiQuery({ name: 'timezone', required: false, type: String })
  @ApiQuery({ name: 'locale', required: false, type: String })
  @ApiResponse({
    status: 302,
    description: 'Redirect to Google authorization.',
  })
  async start(
    @Query(new DtoPipe(LoginQuery)) query: LoginQuery,
    @Res() response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    response.redirect(
      await this.oidc.start(response, query.timezone, query.locale),
    );
  }
  @Public()
  @Get('google/callback')
  @ApiResponse({
    status: 302,
    description:
      'Establish cookie session and redirect to the configured frontend.',
  })
  async callback(
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    response.setHeader('Cache-Control', 'no-store');
    await this.oidc.callback(request, response);
    response.redirect(this.env.webOrigin);
  }
  @Get('csrf')
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['csrfToken'],
      properties: { csrfToken: { type: 'string' } },
    },
  })
  csrf(@Req() request: AuthenticatedRequest) {
    return { csrfToken: request.auth.csrfToken };
  }
  @Post('logout')
  @HttpCode(204)
  @ApiNoContentResponse()
  logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.sessions.logout(request.auth, false, response);
  }
  @Post('logout-all')
  @HttpCode(204)
  @ApiNoContentResponse()
  logoutAll(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.sessions.logout(request.auth, true, response);
  }
}
