"use client";

import { useEffect } from "react";

interface Props {
  /**
   * True when ADMIN_ALLOW_PATH=true, meaning /admin works on any host (e.g. Vercel preview URLs).
   * When false (the default), the service worker only registers on admin.* hostnames.
   */
  allowPath: boolean;
}

/** Registers the admin service worker, and only on the admin subdomain (or when allowPath is true). */
export function ServiceWorkerRegister({ allowPath }: Props) {
  useEffect(() => {
    const onAdminHost = allowPath || window.location.hostname.startsWith("admin.");
    if (!onAdminHost || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/admin/sw.js", { scope: "/" }).catch(() => {
      /* the app works without it; only offline support is lost */
    });
  }, [allowPath]);
  return null;
}
