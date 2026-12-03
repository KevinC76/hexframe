import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HEXFRAME — tactical mech skirmish",
  description: "An original hex-grid mech tactics game. Proof of concept.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
