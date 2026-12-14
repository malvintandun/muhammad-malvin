import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { buildSite } from '../scripts/build.mjs';
import {
  parseArticle,
  parseFrontmatter,
  renderInline,
  renderMarkdown,
} from '../src/markdown.mjs';
import { loadArticles, renderArticlePage, renderHomePage } from '../src/site.mjs';

test('renderMarkdown renders headings, bold, italic, strikethrough, and code', () => {
  const md = [
    '# Main Header',
    '## Sub Header',
    '### Third Header',
    '',
    'Text with **bold**, *italic*, ***both***, ~~strike~~, and `inline **code**`.',
  ].join('\n');

  const { html, headings } = renderMarkdown(md);
  assert.equal(headings.length, 3);
  assert.match(html, /<h1 id="main-header">Main Header<\/h1>/);
  assert.match(html, /<h2 id="sub-header">Sub Header<\/h2>/);
  assert.match(html, /<h3 id="third-header">Third Header<\/h3>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<strong><em>both<\/em><\/strong>/);
  assert.match(html, /<del>strike<\/del>/);
  assert.match(html, /<code>inline \*\*code\*\*<\/code>/);
});

test('renderMarkdown renders blockquotes, lists, task lists, tables, and fenced code', () => {
  const md = [
    '> Outer quote',
    '>',
    '> > Nested quote',
    '',
    '- Parent item',
    '  - Child item',
    '',
    '1. First',
    '2. Second',
    '',
    '- [x] Done',
    '- [ ] Todo',
    '',
    '```js',
    'const x = "<script>";',
    '```',
    '',
    '| Col A | Col B |',
    '| :--- | ---: |',
    '| **left** | `right` |',
    '',
    '---',
  ].join('\n');

  const { html } = renderMarkdown(md);
  assert.match(html, /<blockquote>[\s\S]*<blockquote>/);
  assert.match(html, /<ul>[\s\S]*<li>Parent item\n<ul>\n<li>Child item<\/li>\n<\/ul><\/li>/);
  assert.match(html, /<ol>\n<li>First<\/li>\n<li>Second<\/li>\n<\/ol>/);
  assert.match(html, /<ul class="task-list">/);
  assert.match(html, /checked aria-label="Task item"/);
  assert.match(html, /<pre><code class="language-js">const x = &quot;&lt;script&gt;&quot;;<\/code><\/pre>/);
  assert.match(html, /<table>[\s\S]*<th style="text-align: left">Col A<\/th>/);
  assert.match(html, /<td style="text-align: right"><code>right<\/code><\/td>/);
  assert.match(html, /<hr>/);
});

test('renderInline sanitizes unsafe link URLs and escapes raw HTML', () => {
  const rendered = renderInline('Click [bad](javascript:alert(1)) and <script>alert(1)</script>');
  assert.match(rendered, /href="#"/);
  assert.doesNotMatch(rendered, /<script>/);
  assert.match(rendered, /&lt;script&gt;/);
});

test('parseFrontmatter and parseArticle handle plain markdown without frontmatter', () => {
  const raw = '# Plain Title\n\nA simple **summary** paragraph for testing.';
  const { data } = parseFrontmatter(raw);
  assert.deepEqual(data, {});

  const article = parseArticle('my-first-note.md', raw, new Date('2026-12-01T00:00:00Z'));
  assert.equal(article.slug, 'my-first-note');
  assert.equal(article.title, 'Plain Title');
  assert.equal(article.summary, 'A simple summary paragraph for testing.');
  assert.equal(article.dateIso, '2026-12-01');
});

test('loadArticles reads only published .md files and sorts newest first', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-articles-'));
  try {
    await fs.writeFile(
      path.join(tmpDir, 'older.md'),
      '---\ntitle: Older Post\ndate: 2026-01-10\n---\n\nOld content.'
    );
    await fs.writeFile(
      path.join(tmpDir, 'newer.md'),
      '---\ntitle: Newer Post\ndate: 2026-12-10\ntags: [tech]\n---\n\nNew content.'
    );
    await fs.writeFile(
      path.join(tmpDir, 'draft.md'),
      '---\ntitle: Secret Draft\ndraft: true\n---\n\nHidden.'
    );
    await fs.writeFile(path.join(tmpDir, 'ignore.txt'), 'Not markdown');

    const articles = await loadArticles(tmpDir);
    assert.equal(articles.length, 2);
    assert.equal(articles[0].title, 'Newer Post');
    assert.equal(articles[1].title, 'Older Post');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('buildSite builds static site with theme toggle and Lorem Ipsum formatting', async () => {
  const rootDir = process.cwd();
  const outDir = await fs.mkdtemp(path.join(os.tmpdir(), 'blog-dist-'));
  try {
    const { articles } = await buildSite({ rootDir, outputDir: outDir });
    assert.ok(articles.length >= 1);

    const indexHtml = await fs.readFile(path.join(outDir, 'index.html'), 'utf8');
    const loremHtml = await fs.readFile(
      path.join(outDir, 'articles', 'lorem-ipsum', 'index.html'),
      'utf8'
    );
    const css = await fs.readFile(path.join(outDir, 'styles.css'), 'utf8');
    const js = await fs.readFile(path.join(outDir, 'client.js'), 'utf8');
    const nojekyll = await fs.readFile(path.join(outDir, '.nojekyll'), 'utf8');

    assert.equal(nojekyll, '');

    assert.match(indexHtml, /id="theme-toggle"/);
    assert.match(indexHtml, /Lorem Ipsum/);
    assert.match(loremHtml, /<strong>consectetur adipiscing elit<\/strong>/);
    assert.match(loremHtml, /<em>quis nostrud exercitation ullamco laboris<\/em>/);
    assert.match(loremHtml, /<h2 id="heading-level-2-blockquotes-lists">/);
    assert.match(css, /\[data-theme='dark'\]/);
    assert.match(css, /\[data-theme='light'\]/);
    assert.match(css, /\.article-card-title a::after/);
    assert.match(css, /\.article-card \.card-tag/);
    assert.match(js, /localStorage\.setItem\('theme'/);

    // Ensure rendered pages remain valid standalone HTML fragments.
    assert.match(renderHomePage(articles), /<!DOCTYPE html>/);
    assert.match(renderArticlePage(articles[0]), /<!DOCTYPE html>/);
  } finally {
    await fs.rm(outDir, { recursive: true, force: true });
  }
});
