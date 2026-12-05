# Editing site content

Site content comes from the Markdown files in this folder. After editing, run `npm run build` to read the files afresh, or restart `npm run dev` and refresh the browser; a running development server can retain cached content. The build validates content and stops if a required field is missing or has the wrong type.

## Layout

```
content/
  en/                 English, served at /
  fa/                 Persian, served at /fa/
    site.md           name, surname, tagline, page title/description, nav labels, language-switch and CV labels
    about.md          About section
    projects/NN-slug.md   one file per Work card
    skills/NN-slug.md     the six skill faces (fixed set)
    contact.md        Contact section and links
```

`en/` and `fa/` must mirror each other: same filenames, same structure. When you add, rename or delete a file in one language, do the same in the other.

## File format

Each file starts with YAML frontmatter between `---` lines, followed by an optional Markdown body.

```markdown
---
title: "Laboratory Software"
status: current
---
Body text in **Markdown**.
```

- Quote any value containing `:`, `#`, `@`, `[`, `]` or a leading special character, e.g. `value: "@cr0wn"`.
- Lists can be written as `tags: [A, B]` or as `- item` lines.
- Indent with spaces, never tabs.

## Sections

**site.md**: `lang` (`en`/`fa`), `name`, `surname` (landing wordmark and logo), `tagline`, `meta_title`, `nav` (`about`, `work`, `skills`, `contact`), `language_switch` (label for the *other* language), `cv_label`. Body unused.

**about.md**: `title`, `heading` (one line), `labels` (required sub-headings: `education`, `interests`), `highlights` (3–5 chips), `education` (list of `degree`, `school`, `years`), `interests`. Body: 2–3 intro paragraphs, then optional `## Volunteer & teaching` and `## Certificates` bullet lists (Persian headings in `fa/`).

**projects/NN-slug.md**: `title`, `type` (`work` or `project`), `status` (`current` or `past`; controls the card colour), `period`, `role`, optional `org`, `tags` (2–8). Body: 2–4 sentences, may include a short bullet list. Link a related card with `[text](./NN-slug.md)`; clicking it selects that card. `NN` sets the order in the stack; to add a card, create `13-new-slug.md` in both languages. To reorder, rename the number prefixes in both languages.

**skills/NN-slug.md**: exactly six files with fixed ids, in this order: `01-data` (`data`), `02-development` (`development`), `03-consulting` (`consulting`), `04-office` (`office`), `05-english` (`english`), `06-design` (`design`). Fields: `id` (never change), `title` (shown on the die face, keep it short), `summary` (one line), `items` (4–8). Body: optional short paragraph.

**contact.md**: `title`, `heading`, `footer` (small © line), `links` (each with `kind`, `label`, `value` shown text, `href`). Body: one short paragraph. Never add a phone number.

## Language conventions

- English: Gregorian years (`2016 – present`).
- Persian: Solar Hijri years in Persian digits (`۱۳۹۵ – اکنون`), correct half-spaces (ZWNJ, نیم‌فاصله) as in `کسب‌وکار`, `می‌سازم`.
- Keep facts identical across both languages. Unverified facts are tracked in `../CONTENT-REVIEW.md`.

## CV

The CV button links to the PDF in `public/cv/`. Replace that file to update it; remove it to hide the button.
