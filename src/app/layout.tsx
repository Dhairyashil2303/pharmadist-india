import type { Metadata } from "next";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";

export const metadata: Metadata = {
  title: "PharmaDist India | Enterprise B2B Pharmaceutical Distribution ERP & BI",
  description: "Pan-India B2B Pharmaceutical Distribution ERP & Deterministic Business Intelligence Platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
