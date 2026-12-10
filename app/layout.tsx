import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SignalDesk — Autonomous Multi-Agent Indian Equity Research Desk',
  description:
    'Evidence-grounded multi-agent research desk for NSE equities with deterministic claim verification, prompt-injection quarantine, walk-forward calibration, and risk-managed paper portfolios.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#0B0F14] text-[#E8EDF3] antialiased selection:bg-[#3DDC97]/25 selection:text-[#3DDC97]">
        {children}
      </body>
    </html>
  );
}