import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SignalDesk — Live Indian Market Intelligence & Research Desk',
  description:
    'Live Indian market session monitoring, source-verified multi-agent equity research, manipulation resistance, probabilistic forecasts, and risk-managed paper portfolios.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="min-h-screen bg-[#0A111B] text-[#E7EDF5] antialiased selection:bg-[#72D6C5]/25 selection:text-[#72D6C5]"
      >
        {children}
      </body>
    </html>
  );
}
