import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'All Categories | Lapiez - Computer, Laptop & IT Spares Showroom',
  description: 'Browse all categories of laptops, computer peripherals, CCTV security, printers, adapters, laptop spares and IT hardware at Lapiez.',
};

export default function CategoriesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
