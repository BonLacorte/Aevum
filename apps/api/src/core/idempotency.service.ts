import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { hash } from '../http/crypto';
import { notFound, Problem } from '../http/problem';

@Injectable()
export class IdempotencyService {
  constructor(@Inject(ENVIRONMENT) private readonly env: Environment) {}
  async create<T extends object>(
    tx: Prisma.TransactionClient,
    userId: string,
    operation: string,
    key: string | undefined,
    payload: unknown,
    work: () => Promise<{
      response: T;
      conversationId?: string;
      messageId?: string;
      memoryId?: string;
      memoryVersionId?: string;
      goalId?: string;
      projectId?: string;
      journalEntryId?: string;
    }>,
  ): Promise<T> {
    if (!key || !/^[\x21-\x7e]{1,128}$/.test(key))
      throw new Problem(
        422,
        'IDEMPOTENCY_KEY_REQUIRED',
        'Idempotency-Key must contain 1–128 printable non-space ASCII characters.',
      );
    const keyHash = hash(key);
    const fingerprint = hash(JSON.stringify(payload));
    const now = new Date();
    await tx.idempotencyRecord.deleteMany({
      where: { userId, expiresAt: { lte: now } },
    });
    const existing = await tx.idempotencyRecord.findUnique({
      where: { userId_operation_keyHash: { userId, operation, keyHash } },
    });
    if (existing?.state === 'RETIRED') throw notFound();
    if (existing) {
      if (existing.fingerprint !== fingerprint)
        throw new Problem(
          409,
          'IDEMPOTENCY_CONFLICT',
          'This key was already used with a different request.',
        );
      return existing.response as T;
    }
    const result = await work();
    await tx.idempotencyRecord.create({
      data: {
        userId,
        operation,
        keyHash,
        fingerprint,
        response: result.response as Prisma.InputJsonValue,
        conversationId: result.conversationId,
        messageId: result.messageId,
        memoryId: result.memoryId,
        memoryVersionId: result.memoryVersionId,
        goalId: result.goalId,
        projectId: result.projectId,
        journalEntryId: result.journalEntryId,
        expiresAt: new Date(now.getTime() + this.env.idempotencySeconds * 1000),
      },
    });
    return result.response;
  }
  async retire(
    tx: Prisma.TransactionClient,
    userId: string,
    target:
      | { conversationId: string }
      | { messageId: string }
      | { memoryId: string }
      | { memoryVersionId: string | { in: string[] } }
      | { goalId: string }
      | { projectId: string }
      | { journalEntryId: string },
  ): Promise<void> {
    await tx.idempotencyRecord.updateMany({
      where: { userId, ...target },
      data: {
        state: 'RETIRED',
        fingerprint: null,
        response: Prisma.DbNull,
        conversationId: null,
        messageId: null,
        memoryId: null,
        memoryVersionId: null,
        goalId: null,
        projectId: null,
        journalEntryId: null,
      },
    });
  }
}
