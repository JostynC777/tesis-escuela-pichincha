import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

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

export const metadata: Metadata = {
  title: "Escuela de Educación Básica Pichincha | Lloa - Ecuador",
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
        {children}
      </body>
    </html>
  );
}
