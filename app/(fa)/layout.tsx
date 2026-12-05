import type { ReactNode } from 'react';
import { pageMetadata, RootDocument } from '@/components/RootDocument';

export { viewport } from '@/components/RootDocument';
export const metadata = pageMetadata('fa');

export default function PersianLayout({ children }: { children: ReactNode }) {
  return <RootDocument lang="fa">{children}</RootDocument>;
}
