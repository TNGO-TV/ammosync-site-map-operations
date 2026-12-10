import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = "https://ammosync.co.za";
  const lastModified = "2026-12-10";
  return [
    { url: `${baseUrl}/`, lastModified, changeFrequency: "daily", priority: 1 },
    { url: `${baseUrl}/client`, lastModified, changeFrequency: "daily", priority: 0.9 },
    { url: `${baseUrl}/lab`, lastModified, changeFrequency: "daily", priority: 0.9 },
  ];
}
