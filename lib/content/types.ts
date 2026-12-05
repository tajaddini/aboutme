import type { z } from 'zod';
import type { MarkdownSection } from './markdown';
import type { aboutSchema, contactSchema, Lang, projectSchema, siteSchema, SkillId, skillSchema } from './schema';

export type { Lang, SkillId, MarkdownSection };

export type SiteContent = z.infer<typeof siteSchema>;

export interface AboutContent extends z.infer<typeof aboutSchema> {
  introHtml: string;
  sections: MarkdownSection[];
}

export interface ProjectContent extends z.infer<typeof projectSchema> {
  slug: string;
  html: string;
}

export interface SkillContent extends z.infer<typeof skillSchema> {
  id: SkillId;
  html: string;
}

export interface ContactContent extends z.infer<typeof contactSchema> {
  html: string;
}

/** Everything one language page needs; serialisable so it can cross into client components. */
export interface PageContent {
  lang: Lang;
  dir: 'ltr' | 'rtl';
  site: SiteContent;
  about: AboutContent;
  projects: ProjectContent[];
  skills: SkillContent[];
  contact: ContactContent;
  /** Base-path-aware URL of the CV PDF, or null when no PDF exists in public/cv. */
  cvHref: string | null;
  /** Base-path-aware URL of the same page in the other language. */
  alternateHref: string;
}
