import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PlayLedger | Gaming Center & Platform",
  description: "PlayLedger gaming center operations and platform admin portal",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
