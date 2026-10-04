import { parseMarkdown } from '../search/text';
import type { RetrievalHit } from '../search/retrieval';
import { tokenCounter } from './context';
import { serializeEvidence } from './personal-context';

type Source = { body: string; title: string | null; entryDate: Date };
export function journalEvidenceText(
  v: Source,
  partial = false,
  start: number | null = null,
  end: number | null = null,
) {
  return journalPayload(
    v,
    partial ? [...v.body].slice(start!, end!).join('') : v.body,
    partial,
  );
}
function journalPayload(v: Source, body: string, partial: boolean) {
  return JSON.stringify({
    kind: 'JOURNAL',
    entryDate: v.entryDate.toISOString().slice(0, 10),
    title: v.title,
    body,
    partial,
  });
}
const words = (s: string) => [...s.matchAll(/[\p{L}\p{N}\p{M}]+/gu)];
function codePointMap(body: string) {
  const positions: number[] = [];
  let offset = 0;
  for (const point of body) {
    positions.push(offset);
    offset += point.length;
  }
  positions.push(offset);
  return positions;
}
const normalized = (s: string) => s.normalize('NFKC').toLowerCase();
// Accept only provably exact leaf source spans. Transformed Markdown is ineligible.
export async function journalAnchor(body: string, query: string) {
  const wanted = new Set(words(query).map((m) => normalized(m[0])));
  const tree = await parseMarkdown(body);
  const offsets = new Map(
    codePointMap(body).map((offset, index) => [offset, index]),
  );
  const spans: { start: number; end: number }[] = [];
  const walk = (n: typeof tree) => {
    if (
      [
        'html',
        'definition',
        'footnoteDefinition',
        'image',
        'imageReference',
      ].includes(n.type)
    )
      return;
    const start = n.position?.start.offset,
      end = n.position?.end.offset;
    if (
      ['text', 'code', 'inlineCode'].includes(n.type) &&
      start !== undefined &&
      end !== undefined &&
      n.value
    ) {
      const raw = body.slice(start, end);
      let offset = -1;
      if (raw === n.value) offset = start;
      // Code fences/backticks are accepted only with an exact, unique raw value.
      else if (
        n.type !== 'text' &&
        raw.indexOf(n.value) >= 0 &&
        raw.indexOf(n.value) === raw.lastIndexOf(n.value)
      )
        offset = start + raw.indexOf(n.value);
      if (offset >= 0)
        for (const m of words(n.value)) {
          if (wanted.has(normalized(m[0])))
            spans.push({
              start: offsets.get(offset + m.index)!,
              end: offsets.get(offset + m.index + m[0].length)!,
            });
        }
      return;
    }
    for (const child of n.children ?? []) walk(child);
  };
  walk(tree);
  return spans.sort((a, b) => a.start - b.start || a.end - b.end)[0] ?? null;
}
export async function prepareJournalEvidence(
  hit: RetrievalHit,
  source: Source,
  query: string,
  model: string,
): Promise<RetrievalHit | null> {
  const count = tokenCounter(model),
    positions = codePointMap(source.body),
    offsets = new Map(positions.map((offset, index) => [offset, index]));
  const item = (
    partial: boolean,
    start: number | null,
    end: number | null,
  ): RetrievalHit => ({
    ...hit,
    contentOrSnippet: journalPayload(
      source,
      partial
        ? source.body.slice(positions[start!], positions[end!])
        : source.body,
      partial,
    ),
    truncated: partial,
    journalPartial: partial,
    journalBodyStart: start,
    journalBodyEnd: end,
  });
  // Label E50 conservatively includes the largest permitted label overhead.
  const fits = (h: RetrievalHit) =>
    Buffer.byteLength(h.contentOrSnippet, 'utf8') <= 48 * 1024 &&
    count(serializeEvidence([h]).replace('"E1"', '"E50"')) + 32 <= 3000;
  const full = item(false, null, null);
  if (fits(full)) return full;
  const anchor = await journalAnchor(source.body, query);
  if (!anchor) return null;
  let left = anchor.start,
    right = anchor.end;
  if (!fits(item(true, left, right))) return null;
  // Original token boundaries delimit one contiguous slice, including intervening syntax.
  const boundaries = [
    0,
    ...words(source.body).flatMap((m) => [
      offsets.get(m.index)!,
      offsets.get(m.index + m[0].length)!,
    ]),
    positions.length - 1,
  ];
  const unique = [...new Set(boundaries)].sort((a, b) => a - b);
  let li = unique.indexOf(left) - 1,
    ri = unique.indexOf(right) + 1;
  let ldone = li < 0,
    rdone = ri >= unique.length;
  while (!ldone || !rdone) {
    if (!ldone) {
      const next = unique[li]!;
      if (fits(item(true, next, right))) {
        left = next;
        ldone = --li < 0;
      } else ldone = true;
    }
    if (!rdone) {
      const next = unique[ri]!;
      if (fits(item(true, left, next))) {
        right = next;
        rdone = ++ri >= unique.length;
      } else rdone = true;
    }
  }
  return item(true, left, right);
}
