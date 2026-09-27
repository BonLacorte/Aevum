import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { UnitOfWork } from '../database/unit-of-work';
import { CursorService } from '../core/cursor.service';
import type { PageQuery } from '../core/contracts';
import { Prisma } from '../generated/prisma/client';
import { Problem } from '../http/problem';

export function localCalendarDate(now: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function dateLabel(date: string | null, today: string) {
  return !date
    ? null
    : date === today
      ? 'Today'
      : date < today
        ? 'Past target date'
        : 'Upcoming';
}
export function readSurfaceLimits(source: NodeJS.ProcessEnv) {
  const limit = (key: string) => {
    const n = Number(source[key] ?? 5);
    if (!Number.isSafeInteger(n) || n < 1 || n > 20)
      throw new Error(`Invalid ${key}.`);
    return n;
  };
  return {
    goals: limit('AEVUM_TODAY_GOALS_LIMIT'),
    projects: limit('AEVUM_TODAY_PROJECTS_LIMIT'),
  };
}
@Injectable()
export class SurfacesService {
  private limits = readSurfaceLimits(process.env);
  constructor(
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(CursorService) private cursors: CursorService,
  ) {}
  today(auth: AuthContext, now = new Date()) {
    return this.uow.run(auth, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { timezone: true },
      });
      const today = localCalendarDate(now, user.timezone);
      const goals = await tx.goal.findMany({
        where: { userId: auth.userId, status: 'ACTIVE' },
        orderBy: [
          { targetDate: { sort: 'asc', nulls: 'last' } },
          { updatedAt: 'desc' },
          { id: 'desc' },
        ],
        take: this.limits.goals,
      });
      const projects = await tx.project.findMany({
        where: { userId: auth.userId, status: { in: ['ACTIVE', 'PAUSED'] } },
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take: this.limits.projects,
        include: { goal: { select: { id: true, title: true } } },
      });
      return {
        timezone: user.timezone,
        localDate: today,
        goals: goals.map((g) => {
          const targetDate = g.targetDate?.toISOString().slice(0, 10) ?? null;
          return {
            id: g.id,
            title: g.title,
            status: g.status,
            updatedAt: g.updatedAt.toISOString(),
            targetDate,
            targetDateLabel: dateLabel(targetDate, today),
            goalId: null,
            goalTitle: null,
            href: `/goals?goal=${g.id}`,
          };
        }),
        projects: projects.map((p) => ({
          id: p.id,
          title: p.title,
          status: p.status,
          updatedAt: p.updatedAt.toISOString(),
          targetDate: null,
          targetDateLabel: null,
          goalId: p.goal.id,
          goalTitle: p.goal.title,
          href: `/projects?project=${p.id}`,
        })),
      };
    });
  }
  timeline(auth: AuthContext, query: PageQuery) {
    const limit = this.cursors.limit(query),
      scope = `${auth.userId}:timeline:v1`,
      p = this.cursors.decode(query.cursor, scope);
    if (
      p &&
      (p.length !== 4 ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(p[0]!) ||
        !Number.isFinite(Date.parse(p[0]!)) ||
        !['GOAL', 'PROJECT'].includes(p[1]!) ||
        !/^[0-9a-f-]{36}$/.test(p[2]!) ||
        !['CREATED', 'CURRENT_STATUS'].includes(p[3]!))
    )
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid Timeline cursor.');
    return this.uow.run(auth, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { timezone: true },
      });
      const after = p
        ? Prisma.sql`(occurred_at,kind,id,event) < (${new Date(p[0]!)},${p[1]},${p[2]}::uuid,${p[3]})`
        : Prisma.sql`TRUE`;
      const rows = await tx.$queryRaw<
        {
          id: string;
          kind: 'GOAL' | 'PROJECT';
          event: 'CREATED' | 'CURRENT_STATUS';
          title: string;
          status: string;
          occurred_at: Date;
        }[]
      >(Prisma.sql`
        WITH entries AS (
          SELECT id,'GOAL'::text kind,'CREATED'::text event,title,status::text,created_at occurred_at FROM goals WHERE user_id=${auth.userId}::uuid
          UNION ALL SELECT id,'GOAL','CURRENT_STATUS',title,status::text,status_changed_at FROM goals WHERE user_id=${auth.userId}::uuid AND status_changed_at<>created_at
          UNION ALL SELECT id,'PROJECT','CREATED',title,status::text,created_at FROM projects WHERE user_id=${auth.userId}::uuid
          UNION ALL SELECT id,'PROJECT','CURRENT_STATUS',title,status::text,status_changed_at FROM projects WHERE user_id=${auth.userId}::uuid AND status_changed_at<>created_at
        ) SELECT * FROM entries WHERE ${after} ORDER BY occurred_at DESC,kind DESC,id DESC,event DESC LIMIT ${limit + 1}`);
      const page = rows.slice(0, limit),
        last = page.at(-1);
      return {
        data: page.map((r) => ({
          key: `${r.kind}:${r.id}:${r.event}`,
          id: r.id,
          kind: r.kind,
          event: r.event,
          title: r.title,
          currentStatus: r.status,
          occurredAt: r.occurred_at.toISOString(),
          href:
            r.kind === 'GOAL'
              ? `/goals?goal=${r.id}`
              : `/projects?project=${r.id}`,
        })),
        timezone: user.timezone,
        page: {
          nextCursor:
            rows.length > limit && last
              ? this.cursors.encode(scope, [
                  last.occurred_at.toISOString(),
                  last.kind,
                  last.id,
                  last.event,
                ])
              : null,
        },
      };
    });
  }
}
