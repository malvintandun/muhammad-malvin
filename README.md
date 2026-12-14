# Malvin Tandun — Personal Website & Blog

A clean, zero-dependency personal blog that reads `.md` articles from `articles/` and supports light and dark mode.

## Writing Articles

Add any `.md` file to the [`articles/`](articles/) folder. Optional frontmatter at the top of the file is supported:

```markdown
---
title: My Article Title
date: 2026-12-14
summary: A short description shown on the home page.
tags: [notes, engineering]
---
```

If frontmatter is omitted, the title is inferred from the first `# Heading` (or filename) and the summary from the opening paragraph.

## Commands

- **Run local dev server** (reads `articles/*.md` live on each request):
  ```sh
  npm run dev
  ```
- **Build static site** into `dist/`:
  ```sh
  npm run build
  ```
- **Run tests**:
  ```sh
  npm test
  ```

## Publishing with GitHub Pages

The workflow in [`.github/workflows/pages.yml`](.github/workflows/pages.yml) automatically tests, builds `dist/`, and deploys to GitHub Pages on every push to `develop` (or `main`).

One-time repository setup on GitHub:
1. Open your repository **Settings → Pages**.
2. Under **Build and deployment → Source**, select **GitHub Actions**.

