import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import pg from 'pg';
import { ENVIRONMENT, type Environment } from '../config/environment';

@Injectable()
export class LifecycleCoordinator
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private available = false;
  private closing = false;
  private pool: pg.Pool;
  private timer?: ReturnType<typeof setTimeout>;
  private probe?: Promise<boolean>;
  private stopTasks = new Set<() => Promise<unknown>>();
  private stopping?: Promise<unknown[]>;
  readonly cancellation = new AbortController();
  constructor(@Inject(ENVIRONMENT) private env: Environment) {
    this.pool = new pg.Pool({
      connectionString: env.databaseUrl,
      max: 1,
      connectionTimeoutMillis: env.readinessMs,
      query_timeout: env.readinessMs,
      statement_timeout: env.readinessMs,
    });
    this.pool.on('error', () => {
      this.available = false;
    });
  }
  get ready() {
    return this.available && !this.closing;
  }
  get shuttingDown() {
    return this.closing;
  }
  registerStop(stop: () => Promise<unknown>) {
    this.stopTasks.add(stop);
  }
  async onApplicationBootstrap() {
    await this.check();
    this.schedule();
  }
  private schedule() {
    if (this.closing) return;
    this.timer = setTimeout(() => {
      void this.check().finally(() => this.schedule());
    }, 2000);
    this.timer.unref();
  }
  check(): Promise<boolean> {
    if (this.closing) return Promise.resolve(false);
    this.probe ??= this.inspect().finally(() => {
      this.probe = undefined;
    });
    return this.probe;
  }
  private async inspect() {
    let client: pg.PoolClient | undefined;
    let broken = false;
    try {
      client = await this.pool.connect();
      // Compatibility only: never migrations, recovery or personal-data reads.
      const result = await client.query<{ compatible: boolean }>(`SELECT
        EXISTS(SELECT 1 FROM pg_extension WHERE extname='vector')
        AND EXISTS(SELECT 1 FROM _prisma_migrations WHERE migration_name='20260930000000_journal_retrieval' AND finished_at IS NOT NULL AND rolled_back_at IS NULL)
        AND NOT EXISTS(SELECT 1 FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL)
        AND to_regclass('users') IS NOT NULL AND to_regclass('sessions') IS NOT NULL
        AND to_regclass('journal_entries') IS NOT NULL AND to_regclass('generation_evidence') IS NOT NULL
        AS compatible`);
      this.available = !this.closing && result.rows[0]?.compatible === true;
    } catch {
      broken = true;
      this.available = false;
    } finally {
      client?.release(broken);
    }
    return this.ready;
  }
  beginShutdown() {
    if (this.stopping) return this.stopping;
    this.available = false; // Readiness is withdrawn before admission closes.
    this.closing = true;
    clearTimeout(this.timer);
    this.cancellation.abort();
    this.stopping = Promise.allSettled(
      [...this.stopTasks].map((stop) => Promise.resolve().then(stop)),
    );
    return this.stopping;
  }
  async onApplicationShutdown() {
    await this.beginShutdown();
    await this.pool.end();
  }
}
