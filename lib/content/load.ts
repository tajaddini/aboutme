import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import matter from 'gray-matter';
import type { z } from 'zod';
import { withBase } from '../paths';
import { renderMarkdown, splitSections } from './markdown';
import {
  aboutSchema,
  contactSchema,
  type Lang,
  LANGS,
  projectSchema,
  SKILL_IDS,
  siteSchema,
  skillSchema,
} from './schema';
import type { PageContent } from './types';

const ROOT = process.cwd();
const CONTENT_DIR = join(ROOT, 'content');
const CV_DIR = join(ROOT, 'public', 'cv');

function readDoc<S extends z.ZodType>(file: string, schema: S): { data: z.infer<S>; body: string } {
  const raw = readFileSync(file, 'utf8');
  const { data, content } = matter(raw);
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
    throw new Error(`Invalid frontmatter in ${file.slice(ROOT.length + 1)}:\n${issues}`);
  }
  return { data: parsed.data, body: content };
}

function listMarkdown(dir: string): string[] {
  if (!existsSync(dir)) throw new Error(`Missing content directory: ${dir.slice(ROOT.length + 1)}`);
  return readdirSync(dir)
    .filter((f) => /^\d{2}-[\w-]+\.md$/.test(f))
    .sort();
}

/** Fails the build when en/ and fa/ do not contain the same files. */
function assertMirrored(sub: string): string[] {
  const [a, b] = LANGS.map((lang) => listMarkdown(join(CONTENT_DIR, lang, sub)));
  const missing = a.filter((f) => !b.includes(f)).concat(b.filter((f) => !a.includes(f)));
  if (missing.length) throw new Error(`content/${sub}: files must exist in both languages: ${missing.join(', ')}`);
  return a;
}

function findCv(lang: Lang): string | null {
  if (!existsSync(CV_DIR)) return null;
  const pdfs = readdirSync(CV_DIR).filter((f) => f.toLowerCase().endsWith('.pdf'));
  const preferred = pdfs.find((f) => f.toLowerCase().includes(`-${lang}.pdf`)) ?? pdfs[0];
  return preferred ? withBase(`/cv/${preferred}`) : null;
}

const cache = new Map<Lang, PageContent>();

export function loadContent(lang: Lang): PageContent {
  const hit = cache.get(lang);
  if (hit) return hit;
  const dir = join(CONTENT_DIR, lang);

  const site = readDoc(join(dir, 'site.md'), siteSchema).data;
  if (site.lang !== lang) throw new Error(`content/${lang}/site.md declares lang "${site.lang}"`);

  const aboutDoc = readDoc(join(dir, 'about.md'), aboutSchema);
  const { intro, sections } = splitSections(aboutDoc.body);

  const projects = assertMirrored('projects').map((file) => {
    const doc = readDoc(join(dir, 'projects', file), projectSchema);
    return { ...doc.data, slug: file.replace(/^\d{2}-|\.md$/g, ''), html: renderMarkdown(doc.body) };
  });

  const skillFiles = assertMirrored('skills');
  if (skillFiles.length !== SKILL_IDS.length) {
    throw new Error(`content/${lang}/skills must contain exactly ${SKILL_IDS.length} files`);
  }
  const skills = skillFiles.map((file, i) => {
    const doc = readDoc(join(dir, 'skills', file), skillSchema);
    if (doc.data.id !== SKILL_IDS[i]) {
      throw new Error(`content/${lang}/skills/${file}: expected id "${SKILL_IDS[i]}", got "${doc.data.id}"`);
    }
    return { ...doc.data, html: renderMarkdown(doc.body) };
  });

  const contactDoc = readDoc(join(dir, 'contact.md'), contactSchema);

  const content: PageContent = {
    lang,
    dir: lang === 'fa' ? 'rtl' : 'ltr',
    site,
    about: { ...aboutDoc.data, introHtml: intro, sections },
    projects,
    skills,
    contact: { ...contactDoc.data, html: renderMarkdown(contactDoc.body) },
    cvHref: findCv(lang),
    alternateHref: withBase(lang === 'en' ? '/fa/' : '/'),
  };
  cache.set(lang, content);
  return content;
}
