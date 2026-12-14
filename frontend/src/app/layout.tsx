import type { Metadata } from "next";
import "./globals.css";
import { Bricolage_Grotesque, Instrument_Sans } from "next/font/google";

const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--lx-display" });
const body = Instrument_Sans({ subsets: ["latin"], variable: "--lx-body" });

export const metadata: Metadata = {
  title: "PlayLedger | Gaming Center & Platform",
  description: "PlayLedger gaming center operations and platform admin portal",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body>{children}</body>
    </html>
  );
}
