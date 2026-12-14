/**
 * Zero-dependency Markdown and frontmatter parser tailored for blog articles.
 */

const SAFE_URL_RE = /^(https?:|mailto:|\/|\.\/|\.\.\/|#)/i;

/**
 * Escapes HTML special characters to prevent XSS and broken markup.
 * @param {string} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts a heading or filename into a URL-safe slug.
 * @param {string} text
 * @returns {string}
 */
export function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Sanitizes a URL for href/src attributes.
 * @param {string} url
 * @returns {string}
 */
function sanitizeUrl(url) {
  const trimmed = url.trim();
  if (SAFE_URL_RE.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return '#';
}

/**
 * Strips outer single or double quotes from a YAML scalar value.
 * @param {string} raw
 * @returns {string}
 */
function unquote(raw) {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Parses optional YAML-like frontmatter at the top of a Markdown document.
 * @param {string} source
 * @returns {{ data: Record<string, unknown>, content: string }}
 */
export function parseFrontmatter(source) {
  const normalized = source.replace(/\r\n?/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return { data: {}, content: normalized };
  }

  const [, rawMeta, content] = match;
  const data = {};
  const lines = rawMeta.split('\n');
  let activeListKey = null;

  for (const line of lines) {
    const listMatch = line.match(/^\s*-\s+(.+)$/);
    if (listMatch && activeListKey) {
      data[activeListKey].push(unquote(listMatch[1]));
      continue;
    }

    const kvMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kvMatch) {
      activeListKey = null;
      continue;
    }

    const key = kvMatch[1].trim();
    const rawValue = kvMatch[2].trim();
    activeListKey = null;

    if (rawValue === '') {
      data[key] = [];
      activeListKey = key;
    } else if (rawValue.startsWith('[') && rawValue.endsWith(']')) {
      data[key] = rawValue
        .slice(1, -1)
        .split(',')
        .map((item) => unquote(item))
        .filter(Boolean);
    } else if (rawValue === 'true' || rawValue === 'false') {
      data[key] = rawValue === 'true';
    } else {
      data[key] = unquote(rawValue);
    }
  }

  return { data, content };
}

/**
 * Renders inline Markdown syntax (code, links, images, emphasis, strikethrough).
 * @param {string} text
 * @returns {string}
 */
export function renderInline(text) {
  const tokens = [];
  const storeToken = (html) => {
    const id = `\u0000TOK${tokens.length}\u0000`;
    tokens.push(html);
    return id;
  };

  // Protect inline code spans first so inner syntax is not parsed.
  let out = text.replace(/(`+)([\s\S]*?)\1/g, (_, _ticks, code) => {
    const trimmed = code.startsWith(' ') && code.endsWith(' ') && code.trim().length > 0
      ? code.slice(1, -1)
      : code;
    return storeToken(`<code>${escapeHtml(trimmed)}</code>`);
  });

  // Protect backslash escapes for punctuation characters.
  out = out.replace(/\\([\\`*_{}[\]()#+\-.!~|>])/g, (_, ch) =>
    storeToken(escapeHtml(ch))
  );

  // Images before links so ![alt](url) isn't matched as a link.
  out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, alt, url, title) => {
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    return storeToken(
      `<img src="${sanitizeUrl(url)}" alt="${escapeHtml(alt)}"${titleAttr} loading="lazy">`
    );
  });

  // Links: [label](url "optional title")
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)/g, (_, label, url, title) => {
    const safeUrl = sanitizeUrl(url);
    const isExternal = /^https?:\/\//i.test(safeUrl);
    const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
    const externalAttrs = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';
    const inner = renderInline(label);
    return storeToken(`<a href="${safeUrl}"${titleAttr}${externalAttrs}>${inner}</a>`);
  });

  // Escape remaining raw HTML characters.
  out = escapeHtml(out);

  // Emphasis and strikethrough.
  out = out.replace(/\*\*\*([\s\S]+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  out = out.replace(/___([\s\S]+?)___/g, '<strong><em>$1</em></strong>');
  out = out.replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([\s\S]+?)__/g, '<strong>$1</strong>');
  out = out.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>');
  out = out.replace(/(^|[^\w])_([^_\n]+?)_(?=[^\w]|$)/g, '$1<em>$2</em>');
  out = out.replace(/~~([\s\S]+?)~~/g, '<del>$1</del>');

  // Hard line breaks (two trailing spaces or explicit backslash).
  out = out.replace(/(?: {2,}|\\)\n/g, '<br>\n');

  // Restore protected tokens (expand nested tokens if any).
  let prev;
  do {
    prev = out;
    out = out.replace(/\u0000TOK(\d+)\u0000/g, (_, idx) => tokens[Number(idx)]);
  } while (out !== prev);

  return out;
}

/**
 * Splits a Markdown table row into trimmed cell strings.
 * @param {string} line
 * @returns {string[]}
 */
function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

/**
 * Parses a table alignment separator row; returns alignments array or null.
 * @param {string} line
 * @returns {Array<'left' | 'center' | 'right' | null> | null}
 */
function parseTableAlignments(line) {
  const trimmed = line.trim();
  if (!trimmed.includes('|') && !trimmed.startsWith('-')) return null;
  const cells = splitTableRow(trimmed);
  if (cells.length === 0) return null;

  const alignments = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) return null;
    if (cell.startsWith(':') && cell.endsWith(':')) alignments.push('center');
    else if (cell.endsWith(':')) alignments.push('right');
    else if (cell.startsWith(':')) alignments.push('left');
    else alignments.push(null);
  }
  return alignments;
}

const LIST_ITEM_RE = /^(\s*)([-*+]|\d+\.)\s+(.*)$/;
const HEADING_RE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const HR_RE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const FENCE_RE = /^(\s*)(`{3,}|~{3,})\s*([A-Za-z0-9_+-]*)\s*$/;

/**
 * Parses contiguous list lines (including nested lists) into an HTML list.
 * @param {string[]} lines
 * @param {number} startIndex
 * @param {Set<string>} usedIds
 * @returns {{ html: string, nextIndex: number }}
 */
function parseList(lines, startIndex, usedIds) {
  const firstMatch = lines[startIndex].match(LIST_ITEM_RE);
  const baseIndent = firstMatch[1].length;
  const isOrdered = /\d+\./.test(firstMatch[2]);
  const tag = isOrdered ? 'ol' : 'ul';
  const items = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i];
    if (line.trim() === '') {
      // Peek ahead to see if the list continues after a single blank line.
      if (i + 1 < lines.length && LIST_ITEM_RE.test(lines[i + 1])) {
        const nextMatch = lines[i + 1].match(LIST_ITEM_RE);
        if (nextMatch[1].length >= baseIndent) {
          i += 1;
          continue;
        }
      }
      break;
    }

    const match = line.match(LIST_ITEM_RE);
    if (!match) break;

    const indent = match[1].length;
    const itemIsOrdered = /\d+\./.test(match[2]);

    if (indent < baseIndent) break;
    if (indent === baseIndent && itemIsOrdered !== isOrdered) break;

    if (indent > baseIndent) {
      // Nested list belongs to previous item.
      const nested = parseList(lines, i, usedIds);
      if (items.length > 0) {
        items[items.length - 1].nested.push(nested.html);
      } else {
        items.push({ text: '', nested: [nested.html], task: null });
      }
      i = nested.nextIndex;
      continue;
    }

    let itemText = match[3];
    let task = null;
    const taskMatch = itemText.match(/^\[( |x|X)\]\s+(.*)$/);
    if (taskMatch) {
      task = taskMatch[1].toLowerCase() === 'x';
      itemText = taskMatch[2];
    }

    i += 1;
    // Collect continuation lines indented further than the bullet marker.
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !LIST_ITEM_RE.test(lines[i]) &&
      !HEADING_RE.test(lines[i]) &&
      !FENCE_RE.test(lines[i]) &&
      !HR_RE.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      /^\s{2,}/.test(lines[i])
    ) {
      itemText += ` ${lines[i].trim()}`;
      i += 1;
    }

    items.push({ text: itemText, nested: [], task });
  }

  const hasTasks = items.some((item) => item.task !== null);
  const renderedItems = items
    .map((item) => {
      const checkbox =
        item.task === null
          ? ''
          : `<input type="checkbox" disabled${item.task ? ' checked' : ''} aria-label="Task item"> `;
      const cls = item.task === null ? '' : ' class="task-list-item"';
      const nestedHtml = item.nested.length > 0 ? `\n${item.nested.join('\n')}` : '';
      return `<li${cls}>${checkbox}${renderInline(item.text)}${nestedHtml}</li>`;
    })
    .join('\n');

  const listClass = hasTasks ? ' class="task-list"' : '';
  return {
    html: `<${tag}${listClass}>\n${renderedItems}\n</${tag}>`,
    nextIndex: i,
  };
}

/**
 * Generates a unique heading ID within a document.
 * @param {string} rawText
 * @param {Set<string>} usedIds
 * @returns {string}
 */
function uniqueHeadingId(rawText, usedIds) {
  const base = slugify(rawText.replace(/`([^`]+)`/g, '$1')) || 'section';
  let candidate = base;
  let counter = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

/**
 * Renders block-level Markdown lines to HTML.
 * @param {string[]} lines
 * @param {Set<string>} usedIds
 * @param {Array<{ level: number, text: string, id: string }>} headings
 * @returns {string}
 */
function renderBlocks(lines, usedIds, headings) {
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Skip blank lines.
    if (line.trim() === '') {
      i += 1;
      continue;
    }

    // Fenced code block.
    const fenceMatch = line.match(FENCE_RE);
    if (fenceMatch) {
      const fence = fenceMatch[2];
      const lang = fenceMatch[3];
      const codeLines = [];
      i += 1;
      while (i < lines.length) {
        const closing = lines[i].trim();
        if (closing.startsWith(fence[0].repeat(fence.length)) && /^(`+|~+)$/.test(closing)) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      const langClass = lang ? ` class="language-${escapeHtml(lang)}"` : '';
      const langBadge = lang ? `<span class="code-lang">${escapeHtml(lang)}</span>` : '';
      blocks.push(
        `<div class="code-block"><div class="code-header">${langBadge}<button type="button" class="copy-code-btn" aria-label="Copy code">Copy</button></div><pre><code${langClass}>${escapeHtml(codeLines.join('\n'))}</code></pre></div>`
      );
      continue;
    }

    // Heading.
    const headingMatch = line.match(HEADING_RE);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const rawText = headingMatch[2];
      const id = uniqueHeadingId(rawText, usedIds);
      headings.push({ level, text: rawText, id });
      blocks.push(`<h${level} id="${id}">${renderInline(rawText)}</h${level}>`);
      i += 1;
      continue;
    }

    // Horizontal rule.
    if (HR_RE.test(line)) {
      blocks.push('<hr>');
      i += 1;
      continue;
    }

    // Blockquote.
    if (/^\s*>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && (/^\s*>/.test(lines[i]) || (lines[i].trim() !== '' && quoteLines.length > 0 && !/^(#{1,6}\s|[-*+]\s|\d+\.\s|```|~~~)/.test(lines[i])))) {
        if (/^\s*>/.test(lines[i])) {
          quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        } else {
          quoteLines.push(lines[i]);
        }
        i += 1;
      }
      const innerHtml = renderBlocks(quoteLines, usedIds, headings);
      blocks.push(`<blockquote>\n${innerHtml}\n</blockquote>`);
      continue;
    }

    // Table (header row + separator row).
    if (i + 1 < lines.length && line.includes('|')) {
      const alignments = parseTableAlignments(lines[i + 1]);
      if (alignments) {
        const headerCells = splitTableRow(line);
        const colCount = Math.max(headerCells.length, alignments.length);
        const alignAttr = (idx) =>
          alignments[idx] ? ` style="text-align: ${alignments[idx]}"` : '';

        const theadCells = Array.from({ length: colCount }, (_, idx) => {
          const content = headerCells[idx] ?? '';
          return `<th${alignAttr(idx)}>${renderInline(content)}</th>`;
        }).join('');

        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
          const rowCells = splitTableRow(lines[i]);
          const tds = Array.from({ length: colCount }, (_, idx) => {
            const content = rowCells[idx] ?? '';
            return `<td${alignAttr(idx)}>${renderInline(content)}</td>`;
          }).join('');
          bodyRows.push(`<tr>${tds}</tr>`);
          i += 1;
        }

        const tbody = bodyRows.length > 0 ? `\n<tbody>\n${bodyRows.join('\n')}\n</tbody>` : '';
        blocks.push(
          `<div class="table-wrap"><table>\n<thead><tr>${theadCells}</tr></thead>${tbody}\n</table></div>`
        );
        continue;
      }
    }

    // Ordered or unordered list.
    if (LIST_ITEM_RE.test(line)) {
      const list = parseList(lines, i, usedIds);
      blocks.push(list.html);
      i = list.nextIndex;
      continue;
    }

    // Paragraph.
    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !FENCE_RE.test(lines[i]) &&
      !HEADING_RE.test(lines[i]) &&
      !HR_RE.test(lines[i]) &&
      !/^\s*>/.test(lines[i]) &&
      !LIST_ITEM_RE.test(lines[i]) &&
      !(i + 1 < lines.length && lines[i].includes('|') && parseTableAlignments(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    if (paraLines.length > 0) {
      blocks.push(`<p>${renderInline(paraLines.join('\n'))}</p>`);
    }
  }

  return blocks.join('\n\n');
}

/**
 * Converts a Markdown string into HTML and extracts heading metadata.
 * @param {string} markdown
 * @returns {{ html: string, headings: Array<{ level: number, text: string, id: string }> }}
 */
export function renderMarkdown(markdown) {
  const normalized = markdown.replace(/\r\n?/g, '\n');
  const usedIds = new Set();
  const headings = [];
  const html = renderBlocks(normalized.split('\n'), usedIds, headings);
  return { html, headings };
}

/**
 * Estimates reading time in minutes (minimum 1 minute).
 * @param {string} markdown
 * @returns {number}
 */
export function estimateReadingTime(markdown) {
  const words = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[^\w\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

/**
 * Derives a plain-text excerpt from the first non-heading paragraph.
 * @param {string} markdown
 * @returns {string}
 */
export function extractSummary(markdown) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const collected = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (collected.length > 0) break;
      continue;
    }
    if (/^(#{1,6}\s|```|~~~|>|\|)/.test(trimmed) || HR_RE.test(trimmed)) {
      if (collected.length > 0) break;
      continue;
    }
    collected.push(trimmed);
  }

  const plain = collected
    .join(' ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_~`]/g, '')
    .trim();

  if (plain.length <= 160) return plain;
  return `${plain.slice(0, 157).trimEnd()}...`;
}

/**
 * Formats an ISO/date string into a readable English date.
 * @param {string | Date} input
 * @returns {{ iso: string, label: string, timestamp: number }}
 */
export function formatDate(input) {
  const parsed = input instanceof Date ? input : new Date(input);
  const validDate = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const iso = validDate.toISOString().slice(0, 10);
  const label = validDate.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  });
  return { iso, label, timestamp: validDate.getTime() };
}

/**
 * Parses a Markdown article file into structured metadata and rendered HTML.
 * @param {string} filename
 * @param {string} rawSource
 * @param {Date} fallbackDate
 */
export function parseArticle(filename, rawSource, fallbackDate = new Date()) {
  const baseName = filename.replace(/\.md$/i, '');
  const { data, content } = parseFrontmatter(rawSource);
  const { html, headings } = renderMarkdown(content);

  const firstH1 = headings.find((h) => h.level === 1);
  const fallbackTitle = baseName
    .split(/[-_]+/)
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ');

  const title = typeof data.title === 'string' && data.title.trim()
    ? data.title.trim()
    : firstH1?.text || fallbackTitle;

  const summary =
    typeof data.summary === 'string' && data.summary.trim()
      ? data.summary.trim()
      : typeof data.description === 'string' && data.description.trim()
        ? data.description.trim()
        : extractSummary(content);

  const tags = Array.isArray(data.tags)
    ? data.tags.map((t) => String(t).trim()).filter(Boolean)
    : typeof data.tags === 'string'
      ? data.tags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

  const dateInfo = formatDate(data.date ? String(data.date) : fallbackDate);
  const slug = slugify(typeof data.slug === 'string' && data.slug ? data.slug : baseName);

  return {
    slug,
    filename,
    title,
    summary,
    tags,
    draft: data.draft === true,
    dateIso: dateInfo.iso,
    dateLabel: dateInfo.label,
    timestamp: dateInfo.timestamp,
    readingTime: estimateReadingTime(content),
    html,
    headings,
  };
}
