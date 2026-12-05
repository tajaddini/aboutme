'use client';

import { useEffect, useState } from 'react';
import type { PageContent, SkillId } from '@/lib/content/types';
import { sectionController } from '@/lib/sections/controller';
import { bindSectionInput } from '@/lib/sections/input';
import { sectionFromHash } from '@/lib/sections/sections';
import { Header } from './Header';
import { LoadingScreen } from './LoadingScreen';
import { ParticleStage } from './ParticleStage';
import { About } from './sections/About';
import { Contact } from './sections/Contact';
import { Landing } from './sections/Landing';
import { Section } from './sections/Section';
import { Skills } from './sections/Skills';
import { Work } from './sections/Work';

export function Site({ content }: { content: PageContent }) {
  /** null until mounted: the stage needs the client's motion preference. */
  const [reducedMotion, setReducedMotion] = useState<boolean | null>(null);
  const [project, setProject] = useState(content.projects[0]?.slug ?? '');
  const [skill, setSkill] = useState<SkillId>(content.skills[0].id);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const projectId = params.get('project') === 'data-mentoring' ? 'quera-mentor' : params.get('project');
    const project = content.projects.find((p) => p.slug === projectId);
    const skill = content.skills.find((s) => s.id === params.get('skill'));
    if (project) setProject(project.slug);
    if (skill) setSkill(skill.id);
  }, [content]);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    sectionController.init(sectionFromHash(location.hash), motion.matches);
    setReducedMotion(motion.matches);
    const onMotion = () => {
      sectionController.reducedMotion = motion.matches;
      setReducedMotion(motion.matches);
    };
    motion.addEventListener('change', onMotion);
    const unbind = bindSectionInput(sectionController);
    return () => {
      unbind();
      motion.removeEventListener('change', onMotion);
    };
  }, []);

  const selection = new URLSearchParams();
  if (project !== content.projects[0]?.slug) selection.set('project', project);
  if (skill !== content.skills[0].id) selection.set('skill', skill);

  return (
    <>
      <LoadingScreen />
      {reducedMotion !== null && <ParticleStage dir={content.dir} reducedMotion={reducedMotion} />}
      <Header content={content} selection={selection.toString()} />
      <main>
        <Section index={0} className="landing" label={content.site.name}>
          <Landing site={content.site} />
        </Section>
        <Section index={1} label={content.about.title}>
          <About about={content.about} />
        </Section>
        <Section index={2} label={content.site.nav.work}>
          <Work projects={content.projects} title={content.site.nav.work} active={project} onSelect={setProject} />
        </Section>
        <Section index={3} label={content.site.nav.skills}>
          <Skills skills={content.skills} title={content.site.nav.skills} selected={skill} onSelect={setSkill} />
        </Section>
        <Section index={4} label={content.contact.title}>
          <Contact contact={content.contact} />
        </Section>
      </main>
    </>
  );
}
