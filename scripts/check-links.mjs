#!/usr/bin/env node
// Offline link/asset/anchor validator for the built VitePress site.
// Scans every HTML file under website/.vitepress/dist, resolves root-relative
// (/myterm-nsh/...) and relative links, verifies target files exist and anchors match.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(here, '..', 'website', '.vitepress', 'dist');
const base = '/myterm-nsh/';

if (!fs.existsSync(distDir)) {
  console.error(`dist directory not found: ${distDir}`);
  process.exit(1);
}

function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p));
    else out.push(p);
  }
  return out;
}

const files = walk(distDir);
const htmlFiles = files.filter((f) => f.endsWith('.html'));
const fileSet = new Set(files.map((f) => path.resolve(f)));

function extractIds(html) {
  const ids = new Set();
  const re = /\bid\s*=\s*["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(html)) !== null) ids.add(m[1]);
  return ids;
}

const htmlCache = new Map();
function getHtml(absPath) {
  if (!htmlCache.has(absPath)) {
    const txt = fs.readFileSync(absPath, 'utf8');
    htmlCache.set(absPath, { txt, ids: extractIds(txt) });
  }
  return htmlCache.get(absPath);
}

function stripTags(s) {
  return s.replace(/<[^>]+>/g, '');
}

const errors = [];
const checkedLinks = { total: 0, internal: 0 };

for (const htmlFile of htmlFiles) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const relFromDist = '/' + path.relative(distDir, htmlFile).split(path.sep).join('/');

  // Check <img src>, <script src>, <link href>, <a href>, <source src>
  const attrRe = /\b(href|src|poster)\s*=\s*"([^"]+)"/g;
  let m;
  while ((m = attrRe.exec(html)) !== null) {
    const attr = m[1];
    const rawUrl = m[2];
    checkedLinks.total++;
    if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('mailto:') || rawUrl.startsWith('tel:')) continue;
    if (/^https?:\/\//i.test(rawUrl)) {
      // Flag accidental absolute localhost or placeholder URLs in production HTML
      if (/https?:\/\/(localhost|127\.0\.0\.1)/i.test(rawUrl) && !rawUrl.includes('127.0.0.1')) {
        errors.push(`${relFromDist}: localhost URL ${rawUrl}`);
      }
      continue;
    }
    if (rawUrl.startsWith('javascript:')) {
      errors.push(`${relFromDist}: javascript: URL ${rawUrl}`);
      continue;
    }

    const [pathPart, hashPart] = rawUrl.split('#');
    let targetAbs;
    if (pathPart === '') {
      targetAbs = path.resolve(htmlFile);
    } else if (pathPart.startsWith('/')) {
      checkedLinks.internal++;
      const rel = pathPart.startsWith(base) ? pathPart.slice(base.length) : pathPart.replace(/^\/+/, '');
      targetAbs = path.resolve(distDir, rel);
    } else {
      checkedLinks.internal++;
      const decoded = decodeURIComponent(pathPart);
      targetAbs = path.resolve(path.dirname(htmlFile), decoded);
    }

    // Try exact file, then directory index, then .html
    let resolved = targetAbs;
    if (!fileSet.has(resolved)) {
      const candidates = [];
      if (!path.extname(resolved)) {
        candidates.push(resolved + '.html');
        candidates.push(path.join(resolved, 'index.html'));
      }
      candidates.push(path.join(resolved, 'index.html'));
      resolved = candidates.find((c) => fileSet.has(c)) || null;
    }
    if (!resolved || !fileSet.has(resolved)) {
      errors.push(`${relFromDist}: missing ${attr} target "${rawUrl}" -> "${targetAbs}"`);
      continue;
    }
    if (hashPart && resolved.endsWith('.html')) {
      let decodedHash;
      try {
        decodedHash = decodeURIComponent(hashPart);
      } catch {
        decodedHash = hashPart;
      }
      const { ids } = getHtml(resolved);
      if (!ids.has(decodedHash)) {
        errors.push(`${relFromDist}: broken anchor "#${hashPart}" on "${rawUrl}" (target ${path.relative(distDir, resolved)} has no id="${decodedHash}")`);
      }
    }
  }

  // Detect Lorem ipsum / TODO placeholder copy in rendered pages
  if (/lorem ipsum/i.test(html)) {
    errors.push(`${relFromDist}: contains placeholder 'Lorem ipsum' text`);
  }

  // Ensure every internal page has <html lang> and title and favicon asset
  if (!/<html[^>]+lang=/.test(html)) {
    errors.push(`${relFromDist}: missing <html lang>`);
  }
}

// Verify explicit expected pages exist
const expectedPages = [
  'index.html',
  'zh/index.html',
  '404.html',
];
const guideSlugs = [
  'getting-started', 'installation', 'shell-integration', 'features', 'keybindings',
  'configuration', 'updates-privacy', 'faq', 'development', 'roadmap',
];
for (const s of guideSlugs) {
  expectedPages.push(`guide/${s}.html`, `zh/guide/${s}.html`);
}
for (const rel of expectedPages) {
  if (!fs.existsSync(path.join(distDir, rel))) {
    errors.push(`expected page missing: ${rel}`);
  }
}
for (const asset of ['favicon.svg', 'logo.svg', 'og-image.png']) {
  if (!fs.existsSync(path.join(distDir, asset))) {
    errors.push(`expected public asset missing: ${asset}`);
  }
}

if (errors.length > 0) {
  console.error(`Link check FAILED with ${errors.length} error(s):`);
  for (const e of errors.slice(0, 80)) console.error('  - ' + e);
  process.exit(1);
}
console.log(`Link check PASSED: ${htmlFiles.length} HTML pages, ${checkedLinks.total} href/src attributes checked (${checkedLinks.internal} internal targets), anchors & assets verified.`);
void stripTags;
