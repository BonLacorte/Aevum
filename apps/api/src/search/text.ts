import { createHash } from 'node:crypto';

export const textHash = (text: string) =>
  createHash('sha256').update(text, 'utf8').digest('hex');
type Node = {
  type: string;
  value?: string;
  alt?: string | null;
  children?: Node[];
  position?: { start: { offset?: number }; end: { offset?: number } };
};
export async function searchableGoalProject(source: {
  title: string;
  description: string;
}) {
  const description = await searchableMarkdown(source.description);
  return source.title + (description ? '\n' + description : '');
}
// Fixed field order; preserve canonical Markdown and exact logical UTF-8 bytes.
export function goalEvidence(source: {
  title: string;
  description: string;
  status: string;
  targetDate: Date | null;
}) {
  return JSON.stringify({
    title: source.title,
    description: source.description,
    status: source.status,
    targetDate: source.targetDate?.toISOString().slice(0, 10) ?? null,
  });
}
export function projectEvidence(source: {
  title: string;
  description: string;
  status: string;
}) {
  return JSON.stringify({
    title: source.title,
    description: source.description,
    status: source.status,
  });
}
let parser: Promise<(text: string) => Node> | undefined;
export async function parseMarkdown(markdown: string): Promise<Node> {
  parser ??= Promise.all([
    import('unified'),
    import('remark-parse'),
    import('remark-gfm'),
  ]).then(([u, p, g]) => {
    const processor = u.unified().use(p.default).use(g.default);
    return (text: string) => processor.parse(text);
  });
  return (await parser)(markdown);
}
export async function searchableMarkdown(markdown: string): Promise<string> {
  const walk = (node: Node): string => {
    if (['html', 'definition', 'footnoteDefinition'].includes(node.type))
      return '';
    if (['text', 'code', 'inlineCode'].includes(node.type))
      return node.value ?? '';
    if (node.type === 'image' || node.type === 'imageReference')
      return node.alt ?? '';
    const inline = [
      'paragraph',
      'heading',
      'emphasis',
      'strong',
      'delete',
      'link',
      'linkReference',
    ].includes(node.type);
    return (node.children ?? []).map(walk).join(inline ? '' : ' ');
  };
  return walk(await parseMarkdown(markdown))
    .replace(/\s+/gu, ' ')
    .trim();
}

export async function searchableJournal(source: {
  title: string | null;
  body: string;
}) {
  const body = await searchableMarkdown(source.body);
  return source.title ? source.title + '\n' + body : body;
}
