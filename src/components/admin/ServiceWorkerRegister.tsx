"use client";

import { useEffect } from "react";

/** Registers the admin service worker, and only on the admin subdomain: the public storefront never gets one. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    const onAdminHost = window.location.hostname.startsWith("admin.");
    if (!onAdminHost || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/admin/sw.js", { scope: "/" }).catch(() => {
      /* the app works without it; only offline support is lost */
    });
  }, []);
  return null;
}
