/**
 * Route-level schema.org JSON-LD (FAQPage, HowTo, BreadcrumbList,
 * WebPage + speakable) built from src/seo/seoConfig.json.
 *
 * Plain JS so the same code runs in the browser (usePageSeo) and at build
 * time (scripts/prerender-seo.mjs). Answer engines (Google AI Overviews,
 * Bing Copilot, Perplexity, ChatGPT search) lean heavily on FAQ / HowTo
 * markup whose text matches the visible page, so the page components
 * render exactly these strings.
 *
 * @param {any} seo  parsed seoConfig.json
 * @param {any} route  one entry of seo.publicRoutes
 * @returns {object | null}
 */
export function routeJsonLd(seo, route) {
  if (!route) return null;
  const url = `${seo.siteUrl}${route.path === '/' ? '/' : route.path}`;
  const graph = [];
  const page = {
    '@type': 'WebPage',
    '@id': `${url}#webpage`,
    url,
    name: route.title,
    description: route.description,
    inLanguage: 'en-IN',
    isPartOf: { '@id': `${seo.siteUrl}/#website` },
    about: { '@id': `${seo.siteUrl}/#organization` },
    dateModified: new Date().toISOString().slice(0, 10),
  };
  if (route.speakable) {
    page.speakable = { '@type': 'SpeakableSpecification', cssSelector: ['[data-speakable]', 'h1'] };
  }
  graph.push(page);
  if (route.path !== '/') {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: `${seo.siteUrl}/` },
        { '@type': 'ListItem', position: 2, name: route.label, item: url },
      ],
    });
  }
  if (Array.isArray(route.faq) && route.faq.length) {
    graph.push({
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: route.faq.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    });
  }
  if (route.howTo && Array.isArray(route.howTo.steps)) {
    graph.push({
      '@type': 'HowTo',
      '@id': `${url}#howto`,
      name: route.howTo.name,
      description: route.description,
      totalTime: route.howTo.totalTime,
      estimatedCost: { '@type': 'MonetaryAmount', currency: 'INR', value: '0' },
      tool: [{ '@type': 'HowToTool', name: 'A phone or computer with a web browser' }],
      step: route.howTo.steps.map((s, i) => ({
        '@type': 'HowToStep',
        position: i + 1,
        name: s.name,
        text: s.text,
        url: `${url}#step-${i + 1}`,
      })),
    });
  }
  return { '@context': 'https://schema.org', '@graph': graph };
}
