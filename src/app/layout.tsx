import Script from "next/script";
import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk } from "next/font/google";
import "./globals.css";

const GA_ID = "G-LL12TLDPLP";

const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
  weight: ["400", "500", "700", "800"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "The Fabric Mane", template: "%s | The Fabric Mane" },
  description: "Browse The Fabric Mane's fabrics: lace, velvet, brocade, wool, silk and more. Enquire on WhatsApp.",
  icons: {
    icon: [
      { url: "/logos/favicon/favicon.ico", sizes: "any" },
      { url: "/logos/favicon/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/logos/favicon/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/logos/favicon/apple-touch-icon.png",
  },
  manifest: "/logos/favicon/site.webmanifest",
  openGraph: {
    title: "The Fabric Mane",
    siteName: "The Fabric Mane",
    images: [{ url: "/logos/social/og-image-1200x630.png", width: 1200, height: 630 }],
  },
};

export const viewport: Viewport = {
  themeColor: "#E32F2D",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={hanken.variable} data-scroll-behavior="smooth">
      <body className="flex min-h-screen flex-col bg-white text-ink">
        {children}
        <Script src={`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`} />
        <Script id="ga">{`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${GA_ID}');
        `}</Script>
      </body>
    </html>
  );
}
