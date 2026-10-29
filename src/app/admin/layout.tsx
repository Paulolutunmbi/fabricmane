import type { Metadata, Viewport } from "next";
import { ServiceWorkerRegister } from "@/components/admin/ServiceWorkerRegister";

export const metadata: Metadata = {
  title: { absolute: "Fabric Mane Admin" },
  description: "Private admin for The Fabric Mane.",
  robots: { index: false, follow: false, nocache: true },
  manifest: "/admin/manifest.webmanifest",
  icons: { icon: "/admin-icons/icon-192.png", apple: "/admin-icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "FM Admin", statusBarStyle: "default" },
  other: { "mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  themeColor: "#E32F2D",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // use the whole screen; the pages add safe-area padding
  interactiveWidget: "resizes-content", // the on-screen keyboard shrinks the page instead of covering the input
};

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  // allowPath is a server env var passed to the client component so it can register the SW on any host.
  const allowPath = process.env.ADMIN_ALLOW_PATH === "true";
  return (
    <div className="admin-root min-h-dvh bg-white text-ink">
      {children}
      <ServiceWorkerRegister allowPath={allowPath} />
    </div>
  );
}
