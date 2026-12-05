import { loadContent } from '@/lib/content/load';
import type { Lang } from '@/lib/content/schema';
import { withBase } from '@/lib/paths';
import styles from './LegacyProjects.module.css';

export function LegacyProjects({ lang, detail = false }: { lang: Lang; detail?: boolean }) {
  const { projects, site } = loadContent(lang);
  const locale = lang === 'fa' ? '/fa' : '';
  const route = detail ? 'projects/data-mentoring/' : 'projects/';
  const visibleProjects = detail ? projects.filter((project) => project.slug === 'quera-mentor') : projects;
  if (detail && visibleProjects.length !== 1) throw new Error(`Missing quera-mentor project in ${lang}`);
  return (
    <main className={styles.page}>
      <nav className={styles.nav}>
        <a href={withBase(`${locale}/#work`)}>{site.nav.work}</a>
        <a href={withBase(`${lang === 'en' ? '/fa' : ''}/${route}`)} hrefLang={lang === 'en' ? 'fa' : 'en'}>{site.language_switch}</a>
      </nav>
      <h1>{detail ? visibleProjects[0].title : site.nav.work}</h1>
      {visibleProjects.map((project) => (
        <article className={styles.project} key={project.slug}>
          {!detail && <h2>{project.title}</h2>}
          <p>{project.role} · {project.org} · {project.period}</p>
          <div dangerouslySetInnerHTML={{ __html: project.html }} />
          <a href={withBase(`${locale}/?project=${encodeURIComponent(project.slug)}#work`)}>{site.nav.work} →</a>
        </article>
      ))}
    </main>
  );
}
