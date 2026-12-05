'use client';

import type { ProjectContent } from '@/lib/content/types';
import s from '../Work.module.css';

/** The drawn card: period, title, role/org, prose and tags. */
export function CardBody({ project }: { project: ProjectContent }) {
  return (
    <>
      <div className={s.head}>
        <p className={s.period}>{project.period}</p>
        <h3 className={s.cardTitle}>{project.title}</h3>
        <p className={s.org}>{project.org ? `${project.role} · ${project.org}` : project.role}</p>
      </div>
      <div className={s.scroll} data-scroll-region>
        <div className="prose" dangerouslySetInnerHTML={{ __html: project.html }} />
      </div>
      <ul className={`chips ${s.tags}`}>
        {project.tags.map((tag) => (
          <li key={tag} className="chip">
            {tag}
          </li>
        ))}
      </ul>
    </>
  );
}
