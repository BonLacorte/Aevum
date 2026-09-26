import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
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
  ApiCreatedResponse,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiQuery,
} from '@nestjs/swagger';
import type { AuthenticatedRequest } from '../auth/auth-context';
import { DtoPipe, UuidPipe } from '../http/validation';
import {
  ConversationCreate,
  ConversationList,
  ConversationPatch,
  ConversationQuery,
  ConversationResponse,
  MessageCreate,
  MessageList,
  MessageResponse,
  PageQuery,
  ProfilePatch,
  UserResponse,
  SourcesResponseDto,
} from './contracts';
import { CoreService } from './core.service';

const versionHeader = {
  name: 'X-Resource-Version',
  required: true,
  description:
    'Positive metadata version; missing/invalid 422, stale 409 after ownership check.',
};
const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description:
    '1–128 printable non-space ASCII characters. Retained 24h by default; retired keys return 404.',
};
@ApiTags('Profile')
@Controller('users/me')
export class UserController {
  constructor(@Inject(CoreService) private readonly core: CoreService) {}
  @Get()
  @ApiOkResponse({ type: UserResponse })
  get(@Req() req: AuthenticatedRequest) {
    return this.core.me(req.auth);
  }
  @Patch()
  @ApiBody({ type: ProfilePatch })
  @ApiHeader(versionHeader)
  @ApiOkResponse({ type: UserResponse })
  patch(
    @Req() req: AuthenticatedRequest,
    @Body(new DtoPipe(ProfilePatch)) body: ProfilePatch,
    @Headers('x-resource-version') version?: string,
  ) {
    return this.core.patchMe(req.auth, body, version);
  }
}
@ApiTags('Conversations')
@Controller('conversations')
export class ConversationController {
  constructor(@Inject(CoreService) private readonly core: CoreService) {}
  @Post()
  @ApiBody({ type: ConversationCreate })
  @ApiHeader(idempotencyHeader)
  @ApiCreatedResponse({ type: ConversationResponse })
  create(
    @Req() req: AuthenticatedRequest,
    @Body(new DtoPipe(ConversationCreate)) body: ConversationCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.core.createConversation(req.auth, body, key);
  }
  @Get()
  @ApiOkResponse({ type: ConversationList })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['active', 'archived', 'all'],
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: String,
    description: 'Page size: default 20, max 100; configurable.',
  })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  list(
    @Req() req: AuthenticatedRequest,
    @Query(new DtoPipe(ConversationQuery)) query: ConversationQuery,
  ) {
    return this.core.listConversations(req.auth, query);
  }
  @Get(':conversationId')
  @ApiOkResponse({ type: ConversationResponse })
  get(
    @Req() req: AuthenticatedRequest,
    @Param('conversationId', new UuidPipe()) id: string,
  ) {
    return this.core.getConversation(req.auth, id);
  }
  @Patch(':conversationId')
  @ApiHeader(versionHeader)
  @ApiBody({ type: ConversationPatch })
  @ApiOkResponse({ type: ConversationResponse })
  patch(
    @Req() req: AuthenticatedRequest,
    @Param('conversationId', new UuidPipe()) id: string,
    @Body(new DtoPipe(ConversationPatch)) body: ConversationPatch,
    @Headers('x-resource-version') version?: string,
  ) {
    return this.core.patchConversation(req.auth, id, body, version);
  }
  @Delete(':conversationId')
  @HttpCode(204)
  @ApiHeader(versionHeader)
  @ApiNoContentResponse()
  delete(
    @Req() req: AuthenticatedRequest,
    @Param('conversationId', new UuidPipe()) id: string,
    @Headers('x-resource-version') version?: string,
  ) {
    return this.core.deleteConversation(req.auth, id, version);
  }
  @Get(':conversationId/messages')
  @ApiOkResponse({ type: MessageList })
  @ApiQuery({
    name: 'limit',
    required: false,
    type: String,
    description: 'Page size: default 20, max 100; configurable.',
  })
  @ApiQuery({ name: 'cursor', required: false, type: String })
  messages(
    @Req() req: AuthenticatedRequest,
    @Param('conversationId', new UuidPipe()) id: string,
    @Query(new DtoPipe(PageQuery)) query: PageQuery,
  ) {
    return this.core.listMessages(req.auth, id, query);
  }
  @Post(':conversationId/messages')
  @ApiHeader(idempotencyHeader)
  @ApiBody({ type: MessageCreate })
  @ApiCreatedResponse({ type: MessageResponse })
  message(
    @Req() req: AuthenticatedRequest,
    @Param('conversationId', new UuidPipe()) id: string,
    @Body(new DtoPipe(MessageCreate)) body: MessageCreate,
    @Headers('idempotency-key') key?: string,
  ) {
    return this.core.createMessage(req.auth, id, body, key);
  }
}
@ApiTags('Messages')
@Controller('messages')
export class MessageController {
  constructor(@Inject(CoreService) private readonly core: CoreService) {}
  @Get(':messageId/sources')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: SourcesResponseDto })
  sources(
    @Req() req: AuthenticatedRequest,
    @Param('messageId', new UuidPipe()) id: string,
  ) {
    return this.core.sources(req.auth, id);
  }
  @Delete(':messageId')
  @HttpCode(204)
  @ApiNoContentResponse()
  delete(
    @Req() req: AuthenticatedRequest,
    @Param('messageId', new UuidPipe()) id: string,
  ) {
    return this.core.deleteMessage(req.auth, id);
  }
}
