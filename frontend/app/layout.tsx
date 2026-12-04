import "./globals.css";
import type { ReactNode } from "react";

export const metadata = { title: "Realtime Kanban", description: "Collaborative kanban board" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
