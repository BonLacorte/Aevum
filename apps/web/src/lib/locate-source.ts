import type { Page } from '@aevum/shared';
import { json } from './chat-api';
// Cap automatic navigation work; retained cursor permits explicit further paging.
export async function locateSource<T extends { id: string }>(
  path: string,
  target: string,
  signal: AbortSignal,
) {
  const data: T[] = [];
  let cursor: string | null = null;
  for (let pageNumber = 0; pageNumber < 20; pageNumber++) {
    const page: Page<T> = await json(
      `${path}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      signal,
    );
    data.push(...page.data);
    cursor = page.page.nextCursor;
    if (data.some((item) => item.id === target) || !cursor || signal.aborted)
      break;
  }
  return {
    data,
    page: { nextCursor: cursor },
    found: data.some((item) => item.id === target),
  };
}
