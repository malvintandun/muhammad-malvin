import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { siteConfig } from '../src/config.mjs';
import {
  loadArticles,
  renderArticlePage,
  renderHomePage,
  renderNotFoundPage,
} from '../src/site.mjs';

const rootDir = process.cwd();
const articlesDir = path.join(rootDir, siteConfig.articlesDir);
const srcDir = path.join(rootDir, 'src');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = decodeURIComponent(url.pathname);

    if (pathname === '/styles.css') {
      const css = await fs.readFile(path.join(srcDir, 'styles.css'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
      res.end(css);
      return;
    }

    if (pathname === '/client.js') {
      const js = await fs.readFile(path.join(srcDir, 'client.js'), 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(js);
      return;
    }

    const articles = await loadArticles(articlesDir);

    if (pathname === '/' || pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderHomePage(articles));
      return;
    }

    const articleMatch = pathname.match(/^\/articles\/([^/]+?)(?:\/(?:index\.html)?)?$/);
    if (articleMatch) {
      const slug = articleMatch[1];
      const article = articles.find((item) => item.slug === slug);
      if (article) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderArticlePage(article));
        return;
      }
    }

    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderNotFoundPage());
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(`Internal Server Error: ${err.message}`);
  }
});

server.listen(port, host, () => {
  console.log(`Blog dev server running at http://${host}:${port}`);
  console.log(`Reading Markdown articles from ${articlesDir}`);
});
