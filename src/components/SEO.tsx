import { useEffect } from 'react';

const SITE_URL = 'https://www.marafikimuziki.co.ke';
const DEFAULT_TITLE = 'Marafiki Muziki | Live Music & Events in Kenya';
const DEFAULT_DESCRIPTION = 'Discover Marafiki Muziki live music events in Kenya. Explore event details, view past attendance and reserve your space online.';

type SEOProps = {
  title?: string;
  description?: string;
  path?: string;
  image?: string;
  noIndex?: boolean;
  structuredData?: Record<string, unknown>;
};

function upsertMeta(selector: string, attribute: string, value: string) {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    const [key, keyValue] = selector.match(/\[(name|property)="([^"]+)"\]/)?.slice(1) ?? [];
    if (key && keyValue) element.setAttribute(key, keyValue);
    document.head.appendChild(element);
  }
  element.setAttribute(attribute, value);
}

export default function SEO({ title, description = DEFAULT_DESCRIPTION, path, image, noIndex = false, structuredData }: SEOProps) {
  const canonicalUrl = `${SITE_URL}${path ?? window.location.pathname}`;
  const pageTitle = title ?? DEFAULT_TITLE;

  useEffect(() => {
    document.title = pageTitle;
    upsertMeta('meta[name="description"]', 'content', description);
    upsertMeta('meta[name="robots"]', 'content', noIndex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');
    upsertMeta('meta[property="og:type"]', 'content', 'website');
    upsertMeta('meta[property="og:site_name"]', 'content', 'Marafiki Muziki');
    upsertMeta('meta[property="og:title"]', 'content', pageTitle);
    upsertMeta('meta[property="og:description"]', 'content', description);
    upsertMeta('meta[property="og:url"]', 'content', canonicalUrl);
    if (image) upsertMeta('meta[property="og:image"]', 'content', image);
    upsertMeta('meta[name="twitter:card"]', 'content', image ? 'summary_large_image' : 'summary');
    upsertMeta('meta[name="twitter:title"]', 'content', pageTitle);
    upsertMeta('meta[name="twitter:description"]', 'content', description);

    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalUrl;

    const scriptId = 'page-structured-data';
    document.getElementById(scriptId)?.remove();
    if (structuredData) {
      const script = document.createElement('script');
      script.id = scriptId;
      script.type = 'application/ld+json';
      script.textContent = JSON.stringify(structuredData);
      document.head.appendChild(script);
    }
    return () => document.getElementById(scriptId)?.remove();
  }, [canonicalUrl, description, image, noIndex, pageTitle, structuredData]);

  return null;
}

export { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_URL };
