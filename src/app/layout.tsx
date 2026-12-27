import type { Metadata } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  weight: ["500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://sabi.ng"),
  title: {
    default: "Sabi - AI Study Companion for Nigerian Undergraduates",
    template: "%s | Sabi",
  },
  description:
    "AI study companion for Nigerian undergraduate students. Course questions and guided research with checked APA 7th edition sources.",
  keywords: [
    "Sabi",
    "Nigerian undergraduates",
    "study tool",
    "university coursework",
    "APA citations",
    "AI tutor",
    "Nigeria",
  ],
  alternates: {
    canonical: "/",
    types: {
      "text/markdown": "/llms.txt",
    },
  },
  openGraph: {
    title: "Sabi - AI Study Companion for Nigerian Undergraduates",
    description:
      "AI study companion for Nigerian undergraduate students. Course questions and guided research with checked APA 7th edition sources.",
    url: "https://sabi.ng",
    siteName: "Sabi",
    images: [
      {
        url: "/og-image.svg",
        width: 1200,
        height: 630,
        alt: "Sabi - AI Study Companion for Nigerian Undergraduates",
      },
    ],
    locale: "en_NG",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Sabi - AI Study Companion for Nigerian Undergraduates",
    description:
      "AI study companion for Nigerian undergraduate students. Course questions and guided research with checked APA 7th edition sources.",
    images: ["/og-image.svg"],
  },
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="alternate" type="text/markdown" href="/llms.txt" title="LLMs.txt" />
      </head>
      <body className={inter.className}>{children}</body>
    </html>
  );
}
