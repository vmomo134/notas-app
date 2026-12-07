import Link from "next/link";
import { Suspense } from "react";
import { MenuUsuario } from "@/components/MenuUsuario";
import { RegistrarServiceWorker } from "@/components/RegistrarServiceWorker";
import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";


const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Notas App",
  description: "App de notas creada con Next.js",
  applicationName: "Notas App",
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Notas", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#2563eb",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
  <div className="mx-auto w-full max-w-5xl">
    <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 md:px-8">
      <Link href="/">Inicio</Link>
      <Link href="/about">Acerca de</Link>
      <Link href="/notas">Notas</Link>
      <Link href="/contacto">Contacto</Link>
      <Suspense fallback={null}>
        <MenuUsuario />
      </Suspense>
    </nav>
    {children}
  </div>
  <RegistrarServiceWorker />
</body>
    </html>
  );
}
