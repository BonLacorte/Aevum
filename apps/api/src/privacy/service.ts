import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { UnitOfWork } from '../database/unit-of-work';
import { Problem } from '../http/problem';
import { assertEmpty, eraseWorkspace } from './inventory';
import { PRIVACY_ENV, type PrivacyEnvironment } from './config';

@Injectable()
export class PrivacyService {
  constructor(
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(PRIVACY_ENV) private env: PrivacyEnvironment,
  ) {}

  async erase(auth: AuthContext, account: boolean, body: unknown) {
    const keys = account ? ['confirmation', 'email'] : ['confirmation'];
    if (
      !body ||
      typeof body !== 'object' ||
      Array.isArray(body) ||
      Object.keys(body).length !== keys.length ||
      keys.some((k) => !(k in body))
    )
      throw new Problem(
        422,
        'CONFIRMATION_INVALID',
        'The exact confirmation is required.',
      );
    const input = body as Record<string, unknown>;
    if (
      input.confirmation !==
        (account ? 'DELETE MY ACCOUNT' : 'DELETE ALL WORKSPACE DATA') ||
      (account && typeof input.email !== 'string')
    )
      throw new Problem(
        422,
        'CONFIRMATION_INVALID',
        'The exact confirmation is required.',
      );
    await this.uow.run(
      auth,
      async (tx) => {
        if (account) {
          const identity = await tx.authIdentity.findUnique({
            where: { userId: auth.userId },
            include: { user: true },
          });
          if (
            !identity ||
            identity.email !== input.email ||
            identity.user.email !== input.email
          )
            throw new Problem(
              422,
              'CONFIRMATION_INVALID',
              'Enter your exact current verified email.',
            );
        }
        await eraseWorkspace(tx, auth.userId);
        if (account) {
          await tx.authIdentity.deleteMany({ where: { userId: auth.userId } });
          await tx.user.delete({ where: { id: auth.userId } });
        }
        await assertEmpty(tx, auth.userId, account);
      },
      {
        lockTimeoutMs: this.env.lockMs,
        transactionTimeoutMs: this.env.transactionMs,
        maxAttempts: 1,
      },
    );
  }
}
