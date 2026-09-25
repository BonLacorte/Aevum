import { createHash } from 'node:crypto';

export const textHash = (text: string) =>
  createHash('sha256').update(text, 'utf8').digest('hex');
type Node = {
  type: string;
  value?: string;
  alt?: string | null;
  children?: Node[];
};
let parser: Promise<(text: string) => Node> | undefined;
export async function searchableMarkdown(markdown: string): Promise<string> {
  parser ??= Promise.all([
    import('unified'),
    import('remark-parse'),
    import('remark-gfm'),
  ]).then(([u, p, g]) => {
    const processor = u.unified().use(p.default).use(g.default);
    return (text: string) => processor.parse(text);
  });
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
  return walk((await parser)(markdown))
    .replace(/\s+/gu, ' ')
    .trim();
}
