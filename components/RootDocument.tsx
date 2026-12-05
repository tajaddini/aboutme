import '@fontsource-variable/vazirmatn';
import '@fontsource-variable/jetbrains-mono';
import '@/app/globals.css';
import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { loadContent } from '@/lib/content/load';
import type { Lang } from '@/lib/content/schema';
import { withBase } from '@/lib/paths';

export const viewport: Viewport = {
  themeColor: '#0b0f0e',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export function pageMetadata(lang: Lang, route = '', title?: string, description?: string): Metadata {
  const { site } = loadContent(lang);
  const url = (locale: Lang) => `https://tajaddini.github.io${withBase(`${locale === 'fa' ? '/fa' : ''}/${route}`)}`;
  const canonical = url(lang);
  const pageTitle = title ?? site.meta_title;
  const pageDescription = description ?? site.meta_description;
  return {
    title: pageTitle,
    description: pageDescription,
    alternates: { canonical, languages: { en: url('en'), fa: url('fa') } },
    openGraph: { title: pageTitle, description: pageDescription, url: canonical, type: 'website', locale: lang === 'fa' ? 'fa_IR' : 'en_US' },
  };
}

/** Root <html> for one language tree (each language is its own root layout). */
export function RootDocument({ lang, children }: { lang: Lang; children: ReactNode }) {
  return (
    <html lang={lang} dir={lang === 'fa' ? 'rtl' : 'ltr'}>
      <body>{children}</body>
    </html>
  );
}
