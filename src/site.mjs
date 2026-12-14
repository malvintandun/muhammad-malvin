import fs from 'node:fs/promises';
import path from 'node:path';
import { siteConfig } from './config.mjs';
import { escapeHtml, parseArticle } from './markdown.mjs';

/**
 * Loads and parses all non-draft Markdown articles from the given directory.
 * @param {string} articlesDir
 * @param {{ includeDrafts?: boolean }} options
 */
export async function loadArticles(articlesDir, options = {}) {
  const { includeDrafts = false } = options;
  let entries = [];

  try {
    entries = await fs.readdir(articlesDir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }

  const mdFiles = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.md'))
    .map((entry) => entry.name)
    .sort();

  const articles = await Promise.all(
    mdFiles.map(async (filename) => {
      const fullPath = path.join(articlesDir, filename);
      const [raw, stat] = await Promise.all([
        fs.readFile(fullPath, 'utf8'),
        fs.stat(fullPath),
      ]);
      return parseArticle(filename, raw, stat.mtime);
    })
  );

  return articles
    .filter((article) => includeDrafts || !article.draft)
    .sort((a, b) => b.timestamp - a.timestamp || a.title.localeCompare(b.title));
}

/**
 * Generates the theme-init inline script to prevent light/dark flash on load.
 */
const THEME_INIT_SCRIPT = `<script>
(function () {
  try {
    var saved = localStorage.getItem('theme');
    var preferred = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', saved === 'dark' || saved === 'light' ? saved : preferred);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();
</script>`;

/**
 * Renders the shared HTML shell around page content.
 * @param {{ title: string, description: string, rootPrefix: string, content: string, activeNav?: 'home' | 'article' }} params
 * @returns {string}
 */
export function renderLayout({ title, description, rootPrefix, content, activeNav = 'home' }) {
  const homeHref = rootPrefix === '.' ? './' : `${rootPrefix}/`;
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  ${THEME_INIT_SCRIPT}
  <link rel="stylesheet" href="${rootPrefix}/styles.css">
</head>
<body>
  <a class="skip-link" href="#main-content">Skip to content</a>
  <div class="site-shell">
    <header class="site-header">
      <div class="header-inner">
        <a class="site-brand" href="${homeHref}">
          <span class="brand-mark" aria-hidden="true">M</span>
          <span class="brand-name">${escapeHtml(siteConfig.title)}</span>
        </a>
        <nav class="site-nav" aria-label="Primary">
          <a class="nav-link${activeNav === 'home' ? ' is-active' : ''}" href="${homeHref}">Articles</a>
          <a class="nav-link" href="${escapeHtml(siteConfig.githubUrl)}" target="_blank" rel="noopener noreferrer">GitHub</a>
          <button
            type="button"
            class="theme-toggle"
            id="theme-toggle"
            aria-label="Toggle color theme"
            aria-pressed="false"
            title="Switch between light and dark mode"
          >
            <svg class="icon-sun" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="4"></circle>
              <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>
            </svg>
            <svg class="icon-moon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
            </svg>
            <span class="theme-label">Theme</span>
          </button>
        </nav>
      </div>
    </header>

    <main id="main-content" class="site-main">
      ${content}
    </main>

    <footer class="site-footer">
      <div class="footer-inner">
        <p>&copy; ${year} ${escapeHtml(siteConfig.author)}. Built with plain Markdown.</p>
        <div class="footer-links">
          <a href="mailto:${escapeHtml(siteConfig.email)}">Email</a>
          <a href="${escapeHtml(siteConfig.githubUrl)}" target="_blank" rel="noopener noreferrer">GitHub</a>
        </div>
      </div>
    </footer>
  </div>
  <script src="${rootPrefix}/client.js" defer></script>
</body>
</html>
`;
}

/**
 * Renders the blog home page listing all articles.
 * @param {Array<ReturnType<typeof parseArticle>>} articles
 * @returns {string}
 */
export function renderHomePage(articles) {
  const allTags = Array.from(
    new Set(articles.flatMap((article) => article.tags))
  ).sort((a, b) => a.localeCompare(b));

  const tagFilterHtml =
    allTags.length > 0
      ? `<div class="tag-filter" role="group" aria-label="Filter articles by tag">
          <button type="button" class="tag-pill is-selected" data-tag="all">All</button>
          ${allTags
            .map(
              (tag) =>
                `<button type="button" class="tag-pill" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>`
            )
            .join('')}
        </div>`
      : '';

  const listHtml =
    articles.length === 0
      ? `<div class="empty-state">
          <p>No articles published yet. Add a <code>.md</code> file to <code>articles/</code> to get started.</p>
        </div>`
      : `<ul class="article-list">
          ${articles
            .map((article) => {
              const tagsAttr = escapeHtml(article.tags.join(','));
              const tagsHtml =
                article.tags.length > 0
                  ? `<ul class="card-tags" aria-label="Tags">${article.tags
                      .map((tag) => `<li class="card-tag">${escapeHtml(tag)}</li>`)
                      .join('')}</ul>`
                  : '';
              return `<li class="article-card" data-tags="${tagsAttr}">
                <article>
                  <div class="article-meta">
                    <time datetime="${escapeHtml(article.dateIso)}">${escapeHtml(article.dateLabel)}</time>
                    <span class="meta-dot" aria-hidden="true">&middot;</span>
                    <span>${article.readingTime} min read</span>
                  </div>
                  <h2 class="article-card-title">
                    <a href="./articles/${escapeHtml(article.slug)}/">${escapeHtml(article.title)}</a>
                  </h2>
                  ${article.summary ? `<p class="article-card-summary">${escapeHtml(article.summary)}</p>` : ''}
                  ${tagsHtml}
                </article>
              </li>`;
            })
            .join('\n          ')}
        </ul>`;

  const content = `
    <section class="hero">
      <p class="hero-eyebrow">Personal Blog</p>
      <h1 class="hero-title">${escapeHtml(siteConfig.title)}</h1>
      <p class="hero-subtitle">${escapeHtml(siteConfig.subtitle)}</p>
    </section>

    <section class="articles-section" aria-label="Articles">
      <div class="section-header">
        <h2 class="section-heading">Latest Writing</h2>
        <span class="article-count">${articles.length} ${articles.length === 1 ? 'article' : 'articles'}</span>
      </div>
      ${tagFilterHtml}
      ${listHtml}
    </section>
  `;

  return renderLayout({
    title: `${siteConfig.title} — Blog`,
    description: siteConfig.subtitle,
    rootPrefix: '.',
    content,
    activeNav: 'home',
  });
}

/**
 * Renders an individual article reading page.
 * @param {ReturnType<typeof parseArticle>} article
 * @returns {string}
 */
export function renderArticlePage(article) {
  const tagsHtml =
    article.tags.length > 0
      ? `<ul class="card-tags" aria-label="Tags">${article.tags
          .map((tag) => `<li class="card-tag">${escapeHtml(tag)}</li>`)
          .join('')}</ul>`
      : '';

  const content = `
    <article class="article-page">
      <header class="article-header">
        <a class="back-link" href="../../">
          <span aria-hidden="true">&larr;</span> All articles
        </a>
        <div class="article-meta">
          <time datetime="${escapeHtml(article.dateIso)}">${escapeHtml(article.dateLabel)}</time>
          <span class="meta-dot" aria-hidden="true">&middot;</span>
          <span>${article.readingTime} min read</span>
        </div>
        <h1 class="article-title">${escapeHtml(article.title)}</h1>
        ${article.summary ? `<p class="article-lede">${escapeHtml(article.summary)}</p>` : ''}
        ${tagsHtml}
      </header>

      <div class="prose">
        ${article.html}
      </div>

      <footer class="article-end">
        <a class="back-link" href="../../">
          <span aria-hidden="true">&larr;</span> Back to all articles
        </a>
      </footer>
    </article>
  `;

  return renderLayout({
    title: `${article.title} — ${siteConfig.title}`,
    description: article.summary || siteConfig.subtitle,
    rootPrefix: '../..',
    content,
    activeNav: 'article',
  });
}

/**
 * Renders a simple 404 page.
 * @returns {string}
 */
export function renderNotFoundPage() {
  const content = `
    <section class="empty-state">
      <h1>Page not found</h1>
      <p>The article or page you are looking for does not exist.</p>
      <p><a class="back-link" href="./">&larr; Return home</a></p>
    </section>
  `;

  return renderLayout({
    title: `404 — ${siteConfig.title}`,
    description: 'Page not found',
    rootPrefix: '.',
    content,
    activeNav: 'home',
  });
}
