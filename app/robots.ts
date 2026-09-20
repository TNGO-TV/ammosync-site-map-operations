import type { MetadataRoute } from "next";

/**
 * Public crawl rules for ammosync.com.
 * Portal / auth / join / dev stay out of the index.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/offers", "/news", "/dealers", "/dealer-map", "/assets"],
        disallow: [
          "/app",
          "/app/",
          "/dealer",
          "/dealer/",
          "/operations",
          "/operations/",
          "/auth",
          "/auth/",
          "/join",
          "/join/",
          "/dev",
          "/dev/",
          "/api",
          "/api/",
        ],
      },
    ],
    sitemap: "https://ammosync.com/sitemap.xml",
    host: "https://ammosync.com",
  };
}
