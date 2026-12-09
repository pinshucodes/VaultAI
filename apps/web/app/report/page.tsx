import type { Metadata } from 'next';
import ReportClient from './ReportClient';

export const metadata: Metadata = {
  title: 'Support & Report a Broken Platform — VaultAI',
  description:
    'Contact VaultAI Pro license support or report an AI platform DOM change for instant passive selector updates.',
  alternates: {
    canonical: '/report',
  },
};

export default function ReportPage() {
  return <ReportClient />;
}
