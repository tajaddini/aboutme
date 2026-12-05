import rehypeStringify from 'rehype-stringify';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';

const processor = unified().use(remarkParse).use(remarkGfm).use(remarkRehype).use(rehypeStringify);

/** Markdown → HTML string (build time only). Raw HTML in markdown is dropped by remark-rehype. */
export function renderMarkdown(source: string): string {
  return String(processor.processSync(source)).trim();
}

export interface MarkdownSection {
  title: string;
  html: string;
}

/**
 * Splits a markdown body at level-2 headings: the text before the first `## ` is the intro,
 * every `## Title` block becomes a titled section.
 */
export function splitSections(body: string): { intro: string; sections: MarkdownSection[] } {
  const parts = body.split(/^##\s+(.+)$/m);
  const intro = renderMarkdown(parts[0] ?? '');
  const sections: MarkdownSection[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    sections.push({ title: parts[i].trim(), html: renderMarkdown(parts[i + 1] ?? '') });
  }
  return { intro, sections };
}
