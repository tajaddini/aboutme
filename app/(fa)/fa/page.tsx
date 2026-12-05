import { Site } from '@/components/Site';
import { loadContent } from '@/lib/content/load';

export default function PersianPage() {
  return <Site content={loadContent('fa')} />;
}
