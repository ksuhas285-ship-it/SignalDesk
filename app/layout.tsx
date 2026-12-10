import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SignalDesk — Institutional Indian Equity Research Terminal',
  description:
    'Evidence-gated Indian equity research desk with provenance verification, multi-agent council debate, adversarial firewall, and walk-forward calibration.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="bg-sd-bg text-sd-text antialiased selection:bg-sd-info/25 selection:text-sd-text">
        {children}
      </body>
    </html>
  );
}