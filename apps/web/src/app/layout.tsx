import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { baseUrl } from "@/lib/base-url";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: {
    default: "Harbor CRM",
    template: "%s | Harbor CRM",
  },
  description:
    "A CRM for people, companies and deals, with tasks, notes, an API and an AI assistant that asks before it changes anything.",
  metadataBase: new URL(baseUrl),
  openGraph: {
    title: "Harbor CRM",
    description:
      "A CRM for people, companies and deals, with tasks, notes, an API and an AI assistant that asks before it changes anything.",
    siteName: "Harbor CRM",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary",
    title: "Harbor CRM",
    description:
      "A CRM for people, companies and deals, with tasks, notes, an API and an AI assistant that asks before it changes anything.",
  },
  ...(process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? {
        verification: {
          google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION,
        },
      }
    : {}),
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
