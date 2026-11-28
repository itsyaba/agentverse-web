import type { Metadata } from 'next';
import './globals.css';
import './app.css';

export const metadata: Metadata = {
  title: 'AgentVerse',
  description: 'Plan a bounded mission and inspect every agent handoff, result and payment state.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
