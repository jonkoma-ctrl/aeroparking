import type { MetadataRoute } from "next";

const SITE = "https://kingpark.com.ar";

// Lo público se indexa; el panel, las APIs y las pantallas con datos de una
// reserva puntual no.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin", "/api/", "/mi-reserva", "/validar", "/reservar/resultado"],
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
