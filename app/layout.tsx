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
        className="min-h-screen bg-[#080D13] text-[#F3F6FA] antialiased selection:bg-[#B6F36B]/25 selection:text-[#B6F36B]"
      >
        {children}
      </body>
    </html>
  );
}
