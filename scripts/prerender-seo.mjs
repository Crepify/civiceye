#!/usr/bin/env node
/**
 * Post-build SEO step (runs after `vite build`).
 *
 * CivicEye is a client-rendered SPA, so without this every URL returned the
 * same empty <div id="root"> shell with the home-page title. This script:
 *
 *  1. Writes a static HTML file per PUBLIC route (dist/about/index.html …)
 *     with route-specific <title>, description, canonical, Open Graph and
 *     Twitter tags, plus real crawlable text + links inside #root. React
 *     replaces that fallback as soon as the bundle boots (createRoot, not
 *     hydrate), so users see the normal app.
 *  2. Writes dist/200.html — a neutral `noindex` shell used for every
 *     login-gated route (/map, /report, /dashboard, …) via vercel.json.
 *  3. Generates dist/sitemap.xml from the same route list.
 *
 * Route data lives in src/seo/seoConfig.json (shared with usePageSeo.ts).
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { routeJsonLd } from '../src/seo/structuredData.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
const seo = JSON.parse(readFileSync(join(root, 'src/seo/seoConfig.json'), 'utf8'));
const template = readFileSync(join(dist, 'index.html'), 'utf8');

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function replaceTag(html, re, replacement, label) {
  if (!re.test(html)) throw new Error(`[prerender-seo] could not find ${label} in dist/index.html`);
  return html.replace(re, replacement);
}

function withMeta(html, { title, description, url, robots }) {
  let out = html;
  out = replaceTag(out, /<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`, '<title>');
  out = replaceTag(
    out,
    /<meta\s+name="description"[\s\S]*?\/>/,
    `<meta name="description" content="${esc(description)}" />`,
    'meta description',
  );
  out = replaceTag(out, /<meta name="robots" content="[^"]*" \/>/, `<meta name="robots" content="${robots}" />`, 'meta robots');
  if (url) {
    out = replaceTag(out, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${esc(url)}" />`, 'canonical');
    out = replaceTag(out, /<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${esc(url)}" />`, 'og:url');
  } else {
    out = out.replace(/\s*<link rel="canonical" href="[^"]*" \/>/, '');
  }
  out = replaceTag(out, /<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${esc(title)}" />`, 'og:title');
  out = replaceTag(
    out,
    /<meta\s+property="og:description"[\s\S]*?\/>/,
    `<meta property="og:description" content="${esc(description)}" />`,
    'og:description',
  );
  out = replaceTag(out, /<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${esc(title)}" />`, 'twitter:title');
  out = replaceTag(
    out,
    /<meta\s+name="twitter:description"[\s\S]*?\/>/,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    'twitter:description',
  );
  return out;
}

function faqHtml(route) {
  const parts = [];
  if (route.howTo) {
    parts.push(`<h2 style="font-size:24px;margin:32px 0 12px">${esc(route.howTo.name)}</h2><ol style="padding-left:20px">${route.howTo.steps
      .map((s, i) => `<li id="step-${i + 1}" style="margin:0 0 10px"><strong>${esc(s.name)}.</strong> ${esc(s.text)}</li>`)
      .join('')}</ol>`);
  }
  if (route.faq?.length) {
    parts.push(`<h2 style="font-size:24px;margin:32px 0 12px">Frequently asked questions</h2>${route.faq
      .map((f) => `<h3 style="font-size:17px;margin:18px 0 6px">${esc(f.q)}</h3><p style="margin:0;color:#334155">${esc(f.a)}</p>`)
      .join('')}`);
  }
  return parts.join('');
}

function fallbackBody(route) {
  const nav = seo.publicRoutes
    .map((r) => `<a href="${r.path}" style="color:#4338ca;margin-right:14px">${esc(r.label)}</a>`)
    .join('');
  return `<div data-seo-fallback style="max-width:880px;margin:0 auto;padding:48px 20px;font-family:Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#172b44;line-height:1.6">
  <p style="font-weight:800;font-size:20px;margin:0 0 24px"><a href="/" style="color:#172b44;text-decoration:none">CivicEye <span style="color:#4338ca">Bengaluru</span></a></p>
  <h1 style="font-size:36px;line-height:1.15;margin:0 0 16px">${esc(route.h1)}</h1>
  <p data-speakable style="font-size:18px;color:#475569;margin:0 0 24px">${esc(route.body)}</p>
  <p style="margin:0 0 32px"><a href="/report" style="display:inline-block;background:#4338ca;color:#fff;padding:12px 20px;border-radius:12px;text-decoration:none;font-weight:700">Report an issue</a></p>
  ${faqHtml(route)}
  <nav aria-label="CivicEye pages" style="font-size:14px;margin-top:32px">${nav}</nav>
  <p style="font-size:13px;color:#64748b;margin-top:24px">Contact: <a href="mailto:${esc(seo.email)}" style="color:#4338ca">${esc(seo.email)}</a></p>
</div>`;
}

if (!template.includes('<!--seo-fallback-->')) {
  throw new Error('[prerender-seo] <!--seo-fallback--> marker missing from dist/index.html');
}

// 1) Public routes
for (const route of seo.publicRoutes) {
  const url = `${seo.siteUrl}${route.path === '/' ? '/' : route.path}`;
  const html = withMeta(template, {
    title: route.title,
    description: route.description,
    url,
    robots: 'index, follow, max-image-preview:large',
  }).replace('<!--seo-fallback-->', fallbackBody(route));
  const ld = routeJsonLd(seo, route);
  const withLd = ld
    ? html.replace('</head>', `    <script type="application/ld+json" id="route-jsonld">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>\n  </head>`)
    : html;
  const outFile = route.path === '/' ? join(dist, 'index.html') : join(dist, route.path.slice(1), 'index.html');
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, withLd);
}

// 2) Neutral shell for login-gated routes
const shell = withMeta(template, {
  title: seo.siteName,
  description: seo.defaultDescription,
  url: null,
  robots: 'noindex, nofollow',
}).replace('<!--seo-fallback-->', '');
writeFileSync(join(dist, '200.html'), shell);

// 3) sitemap.xml
const lastmod = new Date().toISOString().slice(0, 10);
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${seo.publicRoutes
  .map(
    (r) => `  <url>
    <loc>${seo.siteUrl}${r.path === '/' ? '/' : r.path}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${r.changefreq}</changefreq>
    <priority>${r.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`;
writeFileSync(join(dist, 'sitemap.xml'), sitemap);

console.log(`[prerender-seo] ✓ ${seo.publicRoutes.length} public pages, 200.html shell, sitemap.xml`);
