import type { Prisma } from '../generated/prisma/client';
import { Problem } from '../http/problem';

export async function expireAttempts(
  tx: Prisma.TransactionClient,
  userId: string,
  now = new Date(),
) {
  await tx.generationAttempt.updateMany({
    where: { userId, status: 'GENERATING', deadlineAt: { lte: now } },
    data: {
      status: 'FAILED',
      failureCode: 'AI_GENERATION_INTERRUPTED',
      completedAt: now,
    },
  });
}
export async function cancelConversationAttempts(
  tx: Prisma.TransactionClient,
  userId: string,
  conversationId: string,
) {
  await tx.generationAttempt.updateMany({
    where: { userId, conversationId, status: 'GENERATING' },
    data: {
      status: 'CANCELLED',
      failureCode: 'AI_CANCELLED',
      completedAt: new Date(),
    },
  });
}
export async function assertNoActiveGeneration(
  tx: Prisma.TransactionClient,
  userId: string,
  conversationId: string,
) {
  await expireAttempts(tx, userId);
  if (
    await tx.generationAttempt.findFirst({
      where: { userId, conversationId, status: 'GENERATING' },
      select: { id: true },
    })
  )
    throw new Problem(
      409,
      'GENERATION_ACTIVE',
      'A response is already being generated in this conversation.',
    );
}
