import { LegacyProjects } from '@/components/LegacyProjects';
import { pageMetadata } from '@/components/RootDocument';
import { loadContent } from '@/lib/content/load';

const project = loadContent('en').projects.find((item) => item.slug === 'quera-mentor');
if (!project) throw new Error('Missing quera-mentor project in en');
export const metadata = pageMetadata('en', 'projects/data-mentoring/', project.title);
export default function MentoringPage() { return <LegacyProjects lang="en" detail />; }
