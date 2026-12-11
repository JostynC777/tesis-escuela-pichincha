import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { PwaRegistrar } from "@/components/PwaRegistrar";
import { SeasonalThemeOverlay } from "@/components/SeasonalThemeOverlay";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["500", "600", "700", "800"],
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1d4ed8",
};

export const metadata: Metadata = {
  title: 'Unidad Educativa "Pichincha" | Lloa - Ecuador',
  description:
    "Portal institucional, gestión docente de calificaciones por trimestres, control de asistencia y analítica de alerta temprana para la prevención de la deserción escolar.",
  keywords: [
    "Escuela Pichincha",
    "Lloa",
    "Educación Básica",
    "Ecuador",
    "MINEDEC",
    "Gestión Escolar",
  ],
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SGA Pichincha",
  },
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.png", type: "image/png" },
      { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${inter.variable} ${jakarta.variable} scroll-smooth bg-slate-50`}
    >
      <body className="font-sans bg-slate-50 text-slate-800 antialiased min-h-screen selection:bg-blue-600 selection:text-white flex flex-col">
        <PwaRegistrar />
        <SeasonalThemeOverlay />
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
