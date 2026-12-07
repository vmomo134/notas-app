"use client";

import { useEffect } from "react";

// Registra el service worker solo en producción (en desarrollo interferiría con HMR).
export function RegistrarServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((error) => {
        console.error("No se pudo registrar el service worker:", error);
      });
  }, []);

  return null;
}
