import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Sistema de Gestión Académica - Unidad Educativa "Pichincha"',
    short_name: "SGA Pichincha",
    description:
      "Plataforma institucional de gestión académica, calificaciones, asistencia QR y portal de familias.",
    start_url: "/login",
    display: "standalone",
    background_color: "#0f172a",
    theme_color: "#1d4ed8",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
