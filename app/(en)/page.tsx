import { Site } from '@/components/Site';
import { loadContent } from '@/lib/content/load';

export default function EnglishPage() {
  return <Site content={loadContent('en')} />;
}
