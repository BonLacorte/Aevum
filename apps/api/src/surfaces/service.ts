import { searchableMarkdown } from '../search/text';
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
      const journal = await tx.journalEntry.findMany({
        where: { userId: auth.userId },
        include: { currentVersion: true },
        orderBy: [
          { currentVersion: { entryDate: 'desc' } },
          { updatedAt: 'desc' },
          { id: 'desc' },
        ],
        take: 3,
      });
      const recentJournal = await Promise.all(
        journal.map(async (j) => ({
          id: j.id,
          title: j.currentVersion!.title,
          entryDate: j.currentVersion!.entryDate.toISOString().slice(0, 10),
          preview: [...(await searchableMarkdown(j.currentVersion!.body))]
            .slice(0, 300)
            .join(''),
          href: `/journal?entry=${j.id}`,
        })),
      );
      return {
        recentJournal,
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
    const limit = this.cursors.limit(query);
    return this.uow.run(auth, async (tx) => {
      const user = await tx.user.findUniqueOrThrow({
        where: { id: auth.userId },
        select: { timezone: true },
      });
      const scope = JSON.stringify([
        auth.userId,
        'timeline:v2',
        user.timezone,
        limit,
      ]);
      const p = this.cursors.decode(query.cursor, scope);
      if (
        p &&
        (p.length !== 6 ||
          !/^\d{4}-\d{2}-\d{2}$/.test(p[0]!) ||
          !['0', '1'].includes(p[1]!) ||
          !Number.isFinite(Date.parse(p[2]!)) ||
          !['JOURNAL', 'GOAL', 'PROJECT'].includes(p[3]!) ||
          !/^[0-9a-f-]{36}$/.test(p[4]!) ||
          !['ENTRY', 'CREATED', 'CURRENT_STATUS'].includes(p[5]!))
      )
        throw new Problem(
          422,
          'INVALID_CURSOR',
          'Timeline changed. Reload it.',
        );
      const after = p
        ? Prisma.sql`(calendar_date,precision_order,tie_time,kind,id,event)<(${p[0]}::date,${Number(p[1])},${new Date(p[2]!)},${p[3]},${p[4]}::uuid,${p[5]})`
        : Prisma.sql`TRUE`;
      const rows = await tx.$queryRaw<
        {
          id: string;
          kind: 'JOURNAL' | 'GOAL' | 'PROJECT';
          event: 'ENTRY' | 'CREATED' | 'CURRENT_STATUS';
          title: string | null;
          status: string | null;
          occurred_at: Date | null;
          calendar_date: Date;
          precision_order: number;
          tie_time: Date;
          version_id: string | null;
        }[]
      >(Prisma.sql`
        WITH stamped AS (
          SELECT id,'GOAL'::text kind,'CREATED'::text event,title,status::text,created_at occurred_at FROM goals WHERE user_id=${auth.userId}::uuid
          UNION ALL SELECT id,'GOAL','CURRENT_STATUS',title,status::text,status_changed_at FROM goals WHERE user_id=${auth.userId}::uuid AND status_changed_at<>created_at
          UNION ALL SELECT id,'PROJECT','CREATED',title,status::text,created_at FROM projects WHERE user_id=${auth.userId}::uuid
          UNION ALL SELECT id,'PROJECT','CURRENT_STATUS',title,status::text,status_changed_at FROM projects WHERE user_id=${auth.userId}::uuid AND status_changed_at<>created_at
        ), entries AS (
          SELECT *, (occurred_at AT TIME ZONE ${user.timezone})::date calendar_date,1 precision_order,occurred_at tie_time,NULL::uuid version_id FROM stamped
          UNION ALL SELECT j.id,'JOURNAL','ENTRY',v.title,NULL::text,NULL::timestamptz,v.entry_date,0,j.updated_at,v.id FROM journal_entries j JOIN journal_entry_versions v ON v.id=j.current_version_id AND v.user_id=j.user_id WHERE j.user_id=${auth.userId}::uuid
        ) SELECT * FROM entries WHERE ${after} ORDER BY calendar_date DESC,precision_order DESC,tie_time DESC,kind DESC,id DESC,event DESC LIMIT ${limit + 1}`);
      const page = rows.slice(0, limit),
        last = page.at(-1);
      return {
        timezone: user.timezone,
        data: page.map((r) => ({
          key: `${r.kind}:${r.id}:${r.event}`,
          id: r.id,
          kind: r.kind,
          event: r.event,
          title: r.title,
          currentStatus: r.status,
          precision: r.kind === 'JOURNAL' ? 'DATE' : 'TIMESTAMP',
          occurredAt: r.occurred_at?.toISOString() ?? null,
          calendarDate: r.calendar_date.toISOString().slice(0, 10),
          entryDate:
            r.kind === 'JOURNAL'
              ? r.calendar_date.toISOString().slice(0, 10)
              : null,
          versionId: r.version_id,
          href:
            r.kind === 'JOURNAL'
              ? `/journal?entry=${r.id}`
              : r.kind === 'GOAL'
                ? `/goals?goal=${r.id}`
                : `/projects?project=${r.id}`,
        })),
        page: {
          nextCursor:
            rows.length > limit && last
              ? this.cursors.encode(scope, [
                  last.calendar_date.toISOString().slice(0, 10),
                  String(last.precision_order),
                  last.tie_time.toISOString(),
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
