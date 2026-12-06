import { useEffect } from 'react';
import seo from './seoConfig.json';
import { routeJsonLd } from './structuredData.js';

/**
 * Per-route <head> management for the SPA.
 *
 * - Public marketing/legal routes get their own title, description,
 *   canonical URL and Open Graph / Twitter tags and are indexable.
 * - Everything behind sign-in (map, report, dashboard, admin, debug…) is
 *   marked `noindex` so search engines don't index login walls.
 *
 * The same data is baked into static HTML at build time by
 * scripts/prerender-seo.mjs so crawlers and link-preview bots that don't run
 * JavaScript (WhatsApp, LinkedIn, X, Slack) still see the right tags.
 */

type PublicRoute = (typeof seo.publicRoutes)[number];

const byPath = new Map<string, PublicRoute>(seo.publicRoutes.map((r) => [r.path, r]));

function setMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function setCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.setAttribute('rel', 'canonical');
    document.head.appendChild(el);
  }
  el.setAttribute('href', href);
}

function setRouteJsonLd(data: Record<string, unknown> | null) {
  const id = 'route-jsonld';
  let el = document.getElementById(id) as HTMLScriptElement | null;
  if (!data) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement('script');
    el.type = 'application/ld+json';
    el.id = id;
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

function privateTitle(pathname: string): string {
  const titles = seo.privateTitles as Record<string, string>;
  const match = Object.keys(titles)
    .sort((a, b) => b.length - a.length)
    .find((p) => pathname === p || pathname.startsWith(`${p}/`));
  return match ? titles[match] : 'CivicEye';
}

export function usePageSeo(pathname: string) {
  useEffect(() => {
    const path = pathname !== '/' ? pathname.replace(/\/+$/, '') : '/';
    const route = byPath.get(path);
    const url = `${seo.siteUrl}${path === '/' ? '/' : path}`;

    if (route) {
      document.title = route.title;
      setMeta('name', 'description', route.description);
      setMeta('name', 'robots', 'index, follow, max-image-preview:large');
      setCanonical(url);
      setMeta('property', 'og:title', route.title);
      setMeta('property', 'og:description', route.description);
      setMeta('property', 'og:url', url);
      setMeta('name', 'twitter:title', route.title);
      setMeta('name', 'twitter:description', route.description);
      setRouteJsonLd(routeJsonLd(seo, route));
    } else {
      setRouteJsonLd(null);
      document.title = `${privateTitle(path)} | ${seo.siteName}`;
      setMeta('name', 'description', seo.defaultDescription);
      // Login-gated / personal pages: keep them out of search results.
      setMeta('name', 'robots', 'noindex, nofollow');
      document.head.querySelector('link[rel="canonical"]')?.remove();
    }
  }, [pathname]);
}
