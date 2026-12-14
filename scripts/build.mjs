import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { siteConfig } from '../src/config.mjs';
import {
  loadArticles,
  renderArticlePage,
  renderHomePage,
  renderNotFoundPage,
} from '../src/site.mjs';

/**
 * Builds the complete static blog into outputDir.
 * @param {{ rootDir?: string, articlesDir?: string, outputDir?: string }} options
 */
export async function buildSite(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const articlesDir = options.articlesDir ?? path.join(rootDir, siteConfig.articlesDir);
  const outputDir = options.outputDir ?? path.join(rootDir, siteConfig.outputDir);
  const srcDir = path.join(rootDir, 'src');

  const articles = await loadArticles(articlesDir);

  await fs.rm(outputDir, { recursive: true, force: true });
  await fs.mkdir(outputDir, { recursive: true });

  await Promise.all([
    fs.copyFile(path.join(srcDir, 'styles.css'), path.join(outputDir, 'styles.css')),
    fs.copyFile(path.join(srcDir, 'client.js'), path.join(outputDir, 'client.js')),
    fs.writeFile(path.join(outputDir, 'index.html'), renderHomePage(articles), 'utf8'),
    fs.writeFile(path.join(outputDir, '404.html'), renderNotFoundPage(), 'utf8'),
    fs.writeFile(path.join(outputDir, '.nojekyll'), '', 'utf8'),
  ]);

  await Promise.all(
    articles.map(async (article) => {
      const articleOutDir = path.join(outputDir, 'articles', article.slug);
      await fs.mkdir(articleOutDir, { recursive: true });
      await fs.writeFile(
        path.join(articleOutDir, 'index.html'),
        renderArticlePage(article),
        'utf8'
      );
    })
  );

  return { articles, outputDir };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { articles, outputDir } = await buildSite();
  console.log(`Built ${articles.length} article(s) into ${outputDir}`);
}
