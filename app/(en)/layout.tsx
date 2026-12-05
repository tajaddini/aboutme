import type { ReactNode } from 'react';
import { pageMetadata, RootDocument } from '@/components/RootDocument';

export { viewport } from '@/components/RootDocument';
export const metadata = pageMetadata('en');

export default function EnglishLayout({ children }: { children: ReactNode }) {
  return <RootDocument lang="en">{children}</RootDocument>;
}
