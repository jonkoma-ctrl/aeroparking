import type { MetadataRoute } from "next";

const SITE = "https://kingpark.com.ar";

// Páginas públicas que tienen que aparecer en Google. Las de reserva por
// destino van con su ?destino= (las rutas /reservar/aeroparque y similares
// sólo redirigen ahí).
export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${SITE}/reservar?destino=aeroparque`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE}/reservar?destino=puerto`, lastModified: now, changeFrequency: "weekly", priority: 0.9 },
    { url: `${SITE}/valet-eventos`, lastModified: now, changeFrequency: "monthly", priority: 0.5 },
    { url: `${SITE}/privacidad`, lastModified: now, changeFrequency: "yearly", priority: 0.2 },
  ];
}
