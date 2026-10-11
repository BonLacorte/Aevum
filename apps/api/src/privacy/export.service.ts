import {
  Inject,
  Injectable,
  Optional,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { LifecycleCoordinator } from '../lifecycle/coordinator';
import pg from 'pg';
import {
  EXPORT_FORMAT,
  EXPORT_ORDER,
  type ExportCompletion,
  type ExportManifest,
  type ExportDataType,
} from '@aevum/shared';
import type { AuthContext } from '../auth/auth-context';
import { ENVIRONMENT, type Environment } from '../config/environment';
import { PrismaService } from '../database/prisma.service';
import { Problem, unauthorized, unavailable } from '../http/problem';
import { PRIVACY_ENV, type PrivacyEnvironment } from './config';
import { exportPage } from './export-records';

@Injectable()
export class ExportService implements OnApplicationShutdown {
  private pool: pg.Pool;
  private active = new Set<AbortController>();
  constructor(
    @Inject(ENVIRONMENT) env: Environment,
    @Inject(PRIVACY_ENV) private settings: PrivacyEnvironment,
    @Inject(PrismaService) private db: PrismaService,
    @Optional()
    @Inject(LifecycleCoordinator)
    private lifecycle?: LifecycleCoordinator,
  ) {
    this.pool = new pg.Pool({
      connectionString: env.databaseUrl,
      max: settings.poolSize,
      connectionTimeoutMillis: settings.acquireMs,
      statement_timeout: settings.statementMs,
    });
    this.pool.on('error', () => {
      /* no SQL, connection string, or personal data in logs */
    });
  }
  async valid(auth: AuthContext) {
    const now = new Date();
    const session = await this.db.session.findFirst({
      where: {
        id: auth.sessionId,
        userId: auth.userId,
        tokenHash: auth.tokenHash,
        revokedAt: null,
        expiresAt: { gt: now },
        absoluteExpiresAt: { gt: now },
        user: { status: 'ACTIVE' },
      },
      select: { id: true },
    });
    if (!session) throw unauthorized();
  }
  async stream(
    auth: AuthContext,
    signal: AbortSignal,
    emit: (type: string, data: unknown) => Promise<void>,
  ) {
    if (this.active.size >= this.settings.concurrency)
      throw new Problem(
        429,
        'EXPORT_BUSY',
        'An export is already running. Please try again later.',
      );
    const controller = new AbortController();
    this.active.add(controller);
    const combined = AbortSignal.any([
      signal,
      controller.signal,
      ...(this.lifecycle ? [this.lifecycle.cancellation.signal] : []),
    ]);
    const timer = setTimeout(
      () => controller.abort(),
      this.settings.lifetimeMs,
    );
    let client: pg.PoolClient | undefined;
    let released = false;
    const discard = () => {
      if (client && !released) {
        released = true;
        client.release(true);
      }
    };
    combined.addEventListener('abort', discard, { once: true });
    try {
      try {
        client = await this.pool.connect();
      } catch {
        throw unavailable();
      }
      combined.throwIfAborted();
      await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const snapshot = await client.query<{ email: string; at: Date }>(
        "SELECT email, statement_timestamp() AS at FROM users WHERE id=$1::uuid AND status='ACTIVE'",
        [auth.userId],
      );
      if (!snapshot.rows[0]) throw unauthorized();
      await this.valid(auth);
      const snapshotAt = snapshot.rows[0].at.toISOString();
      const manifest: ExportManifest = {
        formatVersion: EXPORT_FORMAT,
        snapshotAt,
        account: { userId: auth.userId, email: snapshot.rows[0].email },
        semantics: {
          scope: 'surviving_snapshot',
          timestamps: 'UTC',
          dates: 'YYYY-MM-DD',
          completionRequired: true,
          importSupported: false,
        },
        recordOrder: EXPORT_ORDER,
      };
      const send = async (type: string, data: unknown) => {
        combined.throwIfAborted();
        // Also bounds a test/custom sink; production sink observes stream cancellation.
        let cleanup: () => void = () => {};
        const aborted = new Promise<never>((_, reject) => {
          const abort = () => reject(new Error('EXPORT_ABORTED'));
          combined.addEventListener('abort', abort, { once: true });
          cleanup = () => combined.removeEventListener('abort', abort);
        });
        try {
          await Promise.race([emit(type, data), aborted]);
        } finally {
          cleanup();
        }
        combined.throwIfAborted();
      };
      await send('manifest', manifest);
      const counts = Object.fromEntries(
        EXPORT_ORDER.map((t) => [t, 0]),
      ) as Record<ExportDataType, number>;
      for (const type of EXPORT_ORDER) {
        let after: unknown[] | null = null;
        for (;;) {
          combined.throwIfAborted();
          await this.valid(auth); // fresh view, never the content snapshot
          const page = exportPage(
            type,
            auth.userId,
            after,
            this.settings.pageSize,
          );
          const result = await client.query(page.text, page.values);
          for (const row of result.rows) {
            await send(type, row);
            counts[type]++;
          }
          if (result.rows.length < this.settings.pageSize) break;
          after = page.cursor(result.rows[result.rows.length - 1]);
        }
      }
      await this.valid(auth);
      combined.throwIfAborted();
      await client.query('COMMIT');
      // A reset may commit during COMMIT; verify again immediately before completion.
      await this.valid(auth);
      const completion: ExportCompletion = {
        formatVersion: EXPORT_FORMAT,
        snapshotAt,
        counts,
        totalRecords: Object.values(counts).reduce((a, b) => a + b, 0),
      };
      await send('completion', completion);
      client.release();
      released = true;
    } finally {
      discard(); // destroy rolls back an unfinished snapshot, even a blocked query
      clearTimeout(timer);
      combined.removeEventListener('abort', discard);
      this.active.delete(controller);
    }
  }
  async onApplicationShutdown() {
    for (const controller of this.active) controller.abort();
    await this.pool.end();
  }
}
