import { LegacyProjects } from '@/components/LegacyProjects';
import { pageMetadata } from '@/components/RootDocument';
import { loadContent } from '@/lib/content/load';

export const metadata = pageMetadata('en', 'projects/', loadContent('en').site.nav.work);
export default function ProjectsPage() { return <LegacyProjects lang="en" />; }
