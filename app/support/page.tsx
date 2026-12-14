import type { Metadata } from 'next';
import { ShopSupportPublicPortal } from '@/components/ShopSupportPublicPortal';

export const metadata: Metadata = {
  title: 'SUPPORT | Lapiez Inquiry & Service Workflow',
  description: 'Raise shop or product inquiries, request bench service quotes, or book home service (₹590 advance) and track live status.',
};

export default function SupportPage() {
  return <ShopSupportPublicPortal />;
}
