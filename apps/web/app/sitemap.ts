import type { MetadataRoute } from 'next';
import { SEO_GUIDES } from './guides/data';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://vaultai.itsstoic.online';

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPages: MetadataRoute.Sitemap = [
    { url: `${SITE_URL}/`, changeFrequency: 'weekly', priority: 1.0 },
    { url: `${SITE_URL}/privacy`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${SITE_URL}/report`, changeFrequency: 'monthly', priority: 0.4 },
  ];

  const guidePages: MetadataRoute.Sitemap = SEO_GUIDES.map((guide) => ({
    url: `${SITE_URL}/guides/${guide.slug}`,
    changeFrequency: 'monthly',
    priority: 0.85,
  }));

  return [...staticPages, ...guidePages];
}
