import { Inject, Injectable } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { Prisma } from '../generated/prisma/client';
import type { AuthContext } from '../auth/auth-context';
import { unauthorized } from '../http/problem';

type WorkOptions = {
  timeoutMs?: number;
  maxAttempts?: number;
  lockTimeoutMs?: number;
  transactionTimeoutMs?: number;
};

@Injectable()
export class UnitOfWork {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async retry<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options: WorkOptions = {},
  ): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.$transaction(work, {
          isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: options.timeoutMs
            ? Math.max(1, Math.floor(options.timeoutMs / 4))
            : 10000,
          timeout:
            options.transactionTimeoutMs ??
            (options.timeoutMs
              ? Math.max(1, Math.floor((options.timeoutMs * 3) / 4))
              : 10000),
        });
      } catch (error) {
        if (
          attempt < (options.maxAttempts ?? 3) - 1 &&
          error instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2034', 'P2002'].includes(error.code)
        )
          continue;
        throw error;
      }
    }
  }

  async lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
  }

  async run<T>(
    auth: AuthContext,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
    options: WorkOptions = {},
  ): Promise<T> {
    return this.retry(async (tx) => {
      if (options.lockTimeoutMs)
        await tx.$queryRaw`SELECT set_config('lock_timeout', ${String(options.lockTimeoutMs)}, true)`;
      // One user's writes serialize across API processes, including session revocation.
      await this.lockUser(tx, auth.userId);
      const now = new Date();
      const session = await tx.session.findFirst({
        where: {
          id: auth.sessionId,
          userId: auth.userId,
          tokenHash: auth.tokenHash,
          revokedAt: null,
          expiresAt: { gt: now },
          absoluteExpiresAt: { gt: now },
          user: { status: 'ACTIVE' },
        },
      });
      if (!session) throw unauthorized();
      return work(tx);
    }, options);
  }
}
