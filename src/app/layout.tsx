import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Linkora — Class Project Team Platform",
  description:
    "Your team is one link away. Discover project ideas, find compatible classmates, and collaborate in your class workspace.",
  icons: { icon: "/assets/img/brand/favicon.png" },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
