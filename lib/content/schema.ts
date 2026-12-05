import { z } from 'zod';

/** Frontmatter schemas for `content/{en,fa}/**`. See content/README.md for the editing guide. */

export const LANGS = ['en', 'fa'] as const;
export type Lang = (typeof LANGS)[number];

const text = z.string().trim().min(1);

export const siteSchema = z.object({
  lang: z.enum(LANGS),
  name: text,
  surname: text,
  tagline: text,
  meta_title: text,
  nav: z.object({ about: text, work: text, skills: text, contact: text }),
  language_switch: text,
  cv_label: text,
});

export const aboutSchema = z.object({
  title: text,
  heading: text,
  highlights: z.array(text).min(3).max(5),
  education: z.array(z.object({ degree: text, school: text, years: text })).min(1),
  interests: z.array(text).min(1),
  /** Visible sub-headings of the About section. */
  labels: z.object({ education: text, interests: text }),
});

export const projectSchema = z.object({
  title: text,
  /** `work` = a position or engagement; `project` = something built or delivered. */
  type: z.enum(['work', 'project']),
  status: z.enum(['current', 'past']),
  period: text,
  role: text,
  org: text.optional(),
  tags: z.array(text).min(2).max(8),
});

export const SKILL_IDS = ['data', 'development', 'consulting', 'office', 'english', 'design'] as const;
export type SkillId = (typeof SKILL_IDS)[number];

export const skillSchema = z.object({
  id: z.enum(SKILL_IDS),
  title: text,
  summary: text,
  items: z.array(text).min(4).max(8),
});

const forbiddenContact = /phone|mobile|tel:|whatsapp/i;

export const contactSchema = z.object({
  title: text,
  heading: text,
  /** Small line under the section, e.g. "© 2026 Name". */
  footer: text,
  links: z
    .array(
      z.object({
        kind: text.refine((k) => !forbiddenContact.test(k), 'phone numbers are not published'),
        label: text,
        value: text,
        href: text.refine((h) => !forbiddenContact.test(h), 'phone numbers are not published'),
      }),
    )
    .min(1),
});
