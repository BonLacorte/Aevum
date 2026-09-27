import { enqueueReindex, removeGoalProjectIndex } from '../search/scheduling';
import { removeEvidence } from '../generation/evidence';
import { Inject, Injectable } from '@nestjs/common';
import type { AuthContext } from '../auth/auth-context';
import { PrismaService } from '../database/prisma.service';
import { UnitOfWork } from '../database/unit-of-work';
import { CursorService } from '../core/cursor.service';
import { IdempotencyService } from '../core/idempotency.service';
import {
  Prisma,
  type GoalStatus,
  type ProjectStatus,
} from '../generated/prisma/client';
import { notFound, Problem } from '../http/problem';
import { assertVersion } from '../http/validation';
import { memoryView } from '../memory/contracts';
import type { PageQuery } from '../core/contracts';
import {
  goalView,
  projectView,
  targetDate,
  validateText,
  type GoalCreate,
  type GoalPatch,
  type GoalQuery,
  type ProjectCreate,
  type ProjectPatch,
  type ProjectQuery,
} from './contracts';
type Tx = Prisma.TransactionClient;
export type Kind = 'goals' | 'projects';
const archived = () =>
  new Problem(
    409,
    'PROJECT_ARCHIVED',
    'Restore this Project before editing it or its Memory relations.',
  );
@Injectable()
export class GoalsProjectsService {
  constructor(
    @Inject(PrismaService) private db: PrismaService,
    @Inject(UnitOfWork) private uow: UnitOfWork,
    @Inject(CursorService) private cursors: CursorService,
    @Inject(IdempotencyService) private receipts: IdempotencyService,
  ) {}
  async goal(tx: Tx, userId: string, id: string) {
    const row = await tx.goal.findFirst({ where: { id, userId } });
    if (!row) throw notFound();
    return row;
  }
  async project(tx: Tx, userId: string, id: string) {
    const row = await tx.project.findFirst({ where: { id, userId } });
    if (!row) throw notFound();
    return row;
  }
  private async lockGoals(tx: Tx, userId: string, ids: string[]) {
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM goals WHERE user_id=${userId}::uuid AND id IN (${Prisma.join([...new Set(ids)].sort().map((id) => Prisma.sql`${id}::uuid`))}) ORDER BY id FOR UPDATE`,
    );
  }
  async getGoal(auth: AuthContext, id: string) {
    return this.uow.run(auth, async (tx) => {
      const g = await this.goal(tx, auth.userId, id);
      const [projectCount, memoryCount] = await Promise.all([
        tx.project.count({ where: { userId: auth.userId, goalId: id } }),
        tx.memoryGoalRelation.count({
          where: { userId: auth.userId, goalId: id },
        }),
      ]);
      return { ...goalView(g), projectCount, memoryCount };
    });
  }
  async getProject(auth: AuthContext, id: string) {
    return this.uow.run(auth, async (tx) => {
      const p = await this.project(tx, auth.userId, id);
      const g = await this.goal(tx, auth.userId, p.goalId);
      return {
        ...projectView(p),
        goal: { id: g.id, title: g.title, status: g.status },
        memoryCount: await tx.memoryProjectRelation.count({
          where: { userId: auth.userId, projectId: id },
        }),
      };
    });
  }
  createGoal(auth: AuthContext, body: GoalCreate, key?: string) {
    validateText(body, true);
    const data = {
      title: body.title!.trim(),
      description: body.description ?? '',
      status: body.status ?? ('ACTIVE' as const),
      targetDate: targetDate(body.targetDate) ?? null,
    };
    return this.uow.run(auth, (tx) =>
      this.receipts.create(
        tx,
        auth.userId,
        'goals:create',
        key,
        { ...data, targetDate: body.targetDate ?? null },
        async () => {
          const now = new Date();
          const g = await tx.goal.create({
            data: {
              ...data,
              userId: auth.userId,
              createdAt: now,
              updatedAt: now,
              statusChangedAt: now,
            },
          });
          await enqueueReindex(tx, auth.userId, { goalId: g.id });
          return { goalId: g.id, response: goalView(g) };
        },
      ),
    );
  }
  createProject(auth: AuthContext, body: ProjectCreate, key?: string) {
    validateText(body, true);
    if (!body.goalId)
      throw new Problem(422, 'VALIDATION_FAILED', 'A Goal is required.');
    const data = {
      title: body.title!.trim(),
      description: body.description ?? '',
      status: body.status ?? ('ACTIVE' as const),
      goalId: body.goalId.toLowerCase(),
    };
    return this.uow.run(auth, (tx) =>
      this.receipts.create(
        tx,
        auth.userId,
        'projects:create',
        key,
        data,
        async () => {
          await this.goal(tx, auth.userId, data.goalId);
          await this.lockGoals(tx, auth.userId, [data.goalId]);
          const now = new Date();
          const p = await tx.project.create({
            data: {
              ...data,
              userId: auth.userId,
              createdAt: now,
              updatedAt: now,
              statusChangedAt: now,
            },
          });
          await enqueueReindex(tx, auth.userId, { projectId: p.id });
          return {
            goalId: p.goalId,
            projectId: p.id,
            response: projectView(p),
          };
        },
      ),
    );
  }
  patchGoal(auth: AuthContext, id: string, body: GoalPatch, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const g = await this.goal(tx, auth.userId, id);
      assertVersion(g.version, version);
      validateText(body);
      if (
        (body.title !== undefined && body.title.trim() !== g.title) ||
        (body.description !== undefined && body.description !== g.description)
      )
        await enqueueReindex(tx, auth.userId, { goalId: id });
      return goalView(
        await tx.goal.update({
          where: { id },
          data: {
            title: body.title?.trim(),
            description: body.description,
            status: body.status,
            targetDate: targetDate(body.targetDate),
            version: { increment: 1 },
            statusChangedAt:
              body.status && body.status !== g.status ? new Date() : undefined,
          },
        }),
      );
    });
  }
  patchProject(
    auth: AuthContext,
    id: string,
    body: ProjectPatch,
    version?: string,
  ) {
    return this.uow.run(auth, async (tx) => {
      const p = await this.project(tx, auth.userId, id);
      await this.goal(tx, auth.userId, p.goalId);
      if (body.goalId)
        await this.goal(tx, auth.userId, body.goalId.toLowerCase());
      assertVersion(p.version, version);
      validateText(body);
      if (
        p.status === 'ARCHIVED' &&
        !(
          Object.entries(body).filter(([, v]) => v !== undefined).length ===
            1 &&
          body.status &&
          body.status !== 'ARCHIVED'
        )
      )
        throw archived();
      if (body.goalId)
        await this.lockGoals(tx, auth.userId, [
          p.goalId,
          body.goalId.toLowerCase(),
        ]);
      if (
        (body.title !== undefined && body.title.trim() !== p.title) ||
        (body.description !== undefined && body.description !== p.description)
      )
        await enqueueReindex(tx, auth.userId, { projectId: id });
      return projectView(
        await tx.project.update({
          where: { id },
          data: {
            title: body.title?.trim(),
            description: body.description,
            status: body.status,
            goalId: body.goalId?.toLowerCase(),
            version: { increment: 1 },
            statusChangedAt:
              body.status && body.status !== p.status ? new Date() : undefined,
          },
        }),
      );
    });
  }
  removeGoal(auth: AuthContext, id: string, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const g = await this.goal(tx, auth.userId, id);
      assertVersion(g.version, version);
      await this.lockGoals(tx, auth.userId, [id]);
      if (
        await tx.project.findFirst({
          where: { userId: auth.userId, goalId: id },
          select: { id: true },
        })
      )
        throw new Problem(
          409,
          'GOAL_HAS_PROJECTS',
          'Reassign or permanently delete all Projects before deleting this Goal.',
        );
      await removeEvidence(tx, auth.userId, { goalId: id });
      await removeGoalProjectIndex(tx, auth.userId, { goalId: id });
      await this.receipts.retire(tx, auth.userId, { goalId: id });
      await tx.memoryGoalRelation.deleteMany({
        where: { userId: auth.userId, goalId: id },
      });
      await tx.goal.delete({ where: { id } });
    });
  }
  removeProject(auth: AuthContext, id: string, version?: string) {
    return this.uow.run(auth, async (tx) => {
      const p = await this.project(tx, auth.userId, id);
      assertVersion(p.version, version);
      await removeEvidence(tx, auth.userId, { projectId: id });
      await removeGoalProjectIndex(tx, auth.userId, { projectId: id });
      await this.receipts.retire(tx, auth.userId, { projectId: id });
      await tx.memoryProjectRelation.deleteMany({
        where: { userId: auth.userId, projectId: id },
      });
      await tx.project.delete({ where: { id } });
    });
  }
  private position(cursor: string | undefined, scope: string, size: number) {
    const p = this.cursors.decode(cursor, scope);
    if (
      p &&
      (p.length !== size ||
        !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(p[size - 2]!) ||
        !Number.isFinite(Date.parse(p[size - 2]!)) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
          p[size - 1]!,
        ))
    )
      throw new Problem(422, 'INVALID_CURSOR', 'Invalid collection cursor.');
    return p;
  }
  async listGoals(auth: AuthContext, q: GoalQuery) {
    const status = q.status ?? 'active',
      scope = `${auth.userId}:goals:v1:${status}`,
      limit = this.cursors.limit(q);
    const p = this.position(q.cursor, scope, 3);
    let after: Prisma.GoalWhereInput = {};
    if (p) {
      let date: Date | null;
      try {
        date = p[0] === '' ? null : targetDate(p[0])!;
      } catch {
        throw new Problem(422, 'INVALID_CURSOR', 'Invalid Goal date cursor.');
      }
      const within = [
        { updatedAt: { lt: new Date(p[1]!) } },
        { updatedAt: new Date(p[1]!), id: { lt: p[2]! } },
      ];
      after = date
        ? {
            OR: [
              { targetDate: { gt: date } },
              { targetDate: null },
              { targetDate: date, OR: within },
            ],
          }
        : { targetDate: null, OR: within };
    }
    const rows = await this.db.goal.findMany({
      where: {
        userId: auth.userId,
        ...(status === 'all'
          ? {}
          : { status: status.toUpperCase() as GoalStatus }),
        ...after,
      },
      orderBy: [
        { targetDate: { sort: 'asc', nulls: 'last' } },
        { updatedAt: 'desc' },
        { id: 'desc' },
      ],
      take: limit + 1,
      include: { _count: { select: { projects: true, memories: true } } },
    });
    const page = rows.slice(0, limit),
      last = page.at(-1);
    return {
      data: page.map((g) => ({
        ...goalView(g),
        projectCount: g._count.projects,
        memoryCount: g._count.memories,
      })),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [
                last.targetDate?.toISOString().slice(0, 10) ?? '',
                last.updatedAt.toISOString(),
                last.id,
              ])
            : null,
      },
    };
  }
  async listProjects(auth: AuthContext, q: ProjectQuery) {
    const status = q.status ?? 'active-paused',
      goalId = q.goalId?.toLowerCase(),
      scope = `${auth.userId}:projects:v1:${status}:${goalId ?? 'all'}`,
      limit = this.cursors.limit(q);
    if (goalId) await this.goal(this.db, auth.userId, goalId);
    const p = this.position(q.cursor, scope, 2);
    const rows = await this.db.project.findMany({
      where: {
        userId: auth.userId,
        goalId,
        ...(status === 'all'
          ? {}
          : {
              status: {
                in:
                  status === 'active-paused'
                    ? ['ACTIVE', 'PAUSED']
                    : [status.toUpperCase() as ProjectStatus],
              },
            }),
        ...(p
          ? {
              OR: [
                { updatedAt: { lt: new Date(p[0]!) } },
                { updatedAt: new Date(p[0]!), id: { lt: p[1]! } },
              ],
            }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: {
        goal: { select: { id: true, title: true, status: true } },
        _count: { select: { memories: true } },
      },
    });
    const page = rows.slice(0, limit),
      last = page.at(-1);
    return {
      data: page.map((p) => ({
        ...projectView(p),
        goal: p.goal,
        memoryCount: p._count.memories,
      })),
      page: {
        nextCursor:
          rows.length > limit && last
            ? this.cursors.encode(scope, [
                last.updatedAt.toISOString(),
                last.id,
              ])
            : null,
      },
    };
  }
  relation(
    auth: AuthContext,
    kind: Kind,
    id: string,
    memoryId: string,
    present: boolean,
  ) {
    return this.uow.run(auth, async (tx) => {
      const parent =
        kind === 'goals'
          ? await this.goal(tx, auth.userId, id)
          : await this.project(tx, auth.userId, id);
      if (
        !(await tx.memory.findFirst({
          where: { id: memoryId, userId: auth.userId },
          select: { id: true },
        }))
      )
        throw notFound();
      if (parent.status === 'ARCHIVED') throw archived();
      const userId = auth.userId;
      if (kind === 'goals') {
        if (present)
          await tx.memoryGoalRelation.createMany({
            data: [{ userId, memoryId, goalId: id }],
            skipDuplicates: true,
          });
        else
          await tx.memoryGoalRelation.deleteMany({
            where: { userId, memoryId, goalId: id },
          });
      } else {
        if (present)
          await tx.memoryProjectRelation.createMany({
            data: [{ userId, memoryId, projectId: id }],
            skipDuplicates: true,
          });
        else
          await tx.memoryProjectRelation.deleteMany({
            where: { userId, memoryId, projectId: id },
          });
      }
    });
  }
  async related(auth: AuthContext, kind: Kind, id: string, q: PageQuery) {
    const scope = `${auth.userId}:${kind}:${id}:memories:v1`,
      limit = this.cursors.limit(q),
      p = this.position(q.cursor, scope, 2);
    return this.uow.run(auth, async (tx) => {
      if (kind === 'goals') await this.goal(tx, auth.userId, id);
      else await this.project(tx, auth.userId, id);
      const common = {
        where: {
          userId: auth.userId,
          ...(p
            ? {
                OR: [
                  { createdAt: { lt: new Date(p[0]!) } },
                  { createdAt: new Date(p[0]!), memoryId: { lt: p[1]! } },
                ],
              }
            : {}),
        },
        take: limit + 1,
        orderBy: [
          { createdAt: 'desc' as const },
          { memoryId: 'desc' as const },
        ],
        include: { memory: { include: { activeVersion: true } } },
      };
      const rows =
        kind === 'goals'
          ? await tx.memoryGoalRelation.findMany({
              ...common,
              where: { ...common.where, goalId: id },
            })
          : await tx.memoryProjectRelation.findMany({
              ...common,
              where: { ...common.where, projectId: id },
            });
      const page = rows.slice(0, limit),
        last = page.at(-1);
      return {
        data: page.map((r) => ({
          memory: memoryView(r.memory),
          linkedAt: r.createdAt.toISOString(),
        })),
        page: {
          nextCursor:
            rows.length > limit && last
              ? this.cursors.encode(scope, [
                  last.createdAt.toISOString(),
                  last.memoryId,
                ])
              : null,
        },
      };
    });
  }
}
