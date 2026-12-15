// Génère le site de documentation Coffre (O01) à partir des Markdown du dépôt.
//
// Choix d'outillage (voir site/README.md) : aucun nouveau paquet. Ce script
// n'utilise que la bibliothèque standard de Node (>= 18), convertit un
// sous-ensemble sûr de Markdown (titres, paragraphes, listes, tableaux,
// citations, code, liens, images) et échappe tout le reste. La sortie est
// un dossier de fichiers HTML statiques, sans JavaScript ni ressource
// externe : aucun appel réseau au moment de la construction comme de la
// consultation.
//
// Usage :
//   node site/build.mjs            construit site/dist et vérifie les liens
//   node site/build.mjs --serve    construit, puis sert en local (127.0.0.1)
//   node site/build.mjs --serve --port=8080
import { createServer } from 'node:http'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  lstatSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SITE_DIR = join(ROOT, 'site')
const DIST_DIR = join(SITE_DIR, 'dist')
const MANIFEST = JSON.parse(readFileSync(join(SITE_DIR, 'site.json'), 'utf8'))

const state = {
  bySource: new Map(),
  anchorChecks: [],
  deadLinks: [],
  externalAssets: [],
  externalLinks: 0,
  copiedFiles: new Set(),
  copiedDirs: new Set(),
}
for (const page of MANIFEST.pages) {
  if (state.bySource.has(page.source)) throw new Error(`Source en double : ${page.source}`)
  state.bySource.set(page.source, page.slug)
}

// ---------- utilitaires texte ----------

const HTML_ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }

function escapeWith(text, escapeQuote) {
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '&') {
      const entity = /^&(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]*);/.exec(text.slice(i, i + 34))
      if (entity) {
        out += entity[0]
        i += entity[0].length - 1
      } else {
        out += '&amp;'
      }
    } else if (ch === '"' && escapeQuote) {
      out += '&quot;'
    } else if (HTML_ESCAPES[ch]) {
      out += HTML_ESCAPES[ch]
    } else {
      out += ch
    }
  }
  return out
}

function escapeHtml(text) {
  return escapeWith(text, false)
}

function escapeAttr(text) {
  return escapeWith(text, true)
}

class Slugger {
  constructor() {
    this.seen = new Map()
  }

  // codeql[js/incomplete-multi-character-sanitization]
  slug(text) {
    let base = ''
    let pendingDash = false
    for (const ch of text.trim().toLowerCase()) {
      if (/\s/u.test(ch)) {
        pendingDash = base.length > 0
      } else if (/[\p{L}\p{N}_-]/u.test(ch)) {
        if (pendingDash) {
          base += '-'
          pendingDash = false
        }
        base += ch
      }
    }
    const count = this.seen.get(base) ?? 0
    this.seen.set(base, count + 1)
    return count === 0 ? base : `${base}-${count}`
  }
}

function plainText(md) {
  return md
    .replace(/`+([^`]*)`+/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<([A-Za-z][^>\s]*)>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(?<![\w])__([^_]+)__(?![\w])/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, '$1')
    .replace(/(?<![\w])_([^_]+)_(?![\w])/g, '$1')
    .replace(/\\([\\`[\]()*#+\-.!<>_~|])/g, '$1')
    .trim()
}

// ---------- chemins (relatifs au dépôt, séparateur « / ») ----------

function dirnamePosix(p) {
  const at = p.lastIndexOf('/')
  return at < 0 ? '.' : p.slice(0, at)
}

function normalizePosix(p) {
  const out = []
  for (const part of p.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') out.pop()
    else out.push(part)
  }
  return out.join('/')
}

const COPY_EXTENSIONS = new Set([
  '.md',
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.svg',
  '.webp',
  '.ico',
  '.txt',
  '.css',
  '.pdf',
])

function isCopyableFile(rel) {
  const segments = rel.split('/')
  if (segments.some((seg) => seg.startsWith('.') && seg !== '.github')) return false
  if (rel === 'site/dist' || rel.startsWith('site/dist/')) return false
  const dot = rel.lastIndexOf('.')
  if (dot < 0) return segments.length === 1
  return COPY_EXTENSIONS.has(rel.slice(dot).toLowerCase())
}

function copyPath(rel) {
  const abs = join(ROOT, ...rel.split('/'))
  const info = lstatSync(abs)
  if (info.isSymbolicLink()) {
    throw new Error(`copie refusée (symlink) : ${rel}`)
  }
  if (info.isDirectory()) {
    if (state.copiedDirs.has(rel)) return
    state.copiedDirs.add(rel)
    for (const name of readdirSync(abs).sort()) {
      if (name.startsWith('.') && name !== '.github') continue
      const childRel = rel === '' ? name : `${rel}/${name}`
      const childAbs = join(ROOT, ...childRel.split('/'))
      const childInfo = lstatSync(childAbs)
      if (childInfo.isSymbolicLink()) continue
      if (childInfo.isDirectory() || isCopyableFile(childRel)) copyPath(childRel)
    }
    return
  }
  if (state.copiedFiles.has(rel)) return
  state.copiedFiles.add(rel)
  const target = join(DIST_DIR, ...rel.split('/'))
  mkdirSync(join(target, '..'), { recursive: true })
  copyFileSync(abs, target)
}

// ---------- résolution des liens ----------

function resolveHref(dest, sourceRel, isImage) {
  const raw = dest.trim()
  if (/^(https?:)?\/\//i.test(raw) || /^(mailto:|tel:|ftp:)/i.test(raw)) {
    if (isImage) state.externalAssets.push(`${sourceRel} → ${raw}`)
    else state.externalLinks += 1
    return raw
  }
  const hashAt = raw.indexOf('#')
  const pathPart = hashAt >= 0 ? raw.slice(0, hashAt) : raw
  const anchor = hashAt >= 0 ? raw.slice(hashAt + 1) : ''
  const suffix = anchor ? `#${anchor}` : ''
  if (!pathPart) {
    const slug = state.bySource.get(sourceRel)
    if (slug && anchor) state.anchorChecks.push({ from: sourceRel, target: slug, anchor })
    return anchor ? `#${anchor}` : '#'
  }
  let decoded = pathPart
  try {
    decoded = decodeURIComponent(pathPart)
  } catch {
    decoded = pathPart
  }
  if (decoded.startsWith('/')) decoded = decoded.slice(1)
  const resolved = normalizePosix(
    dirnamePosix(sourceRel) === '.' ? decoded : `${dirnamePosix(sourceRel)}/${decoded}`,
  )
  if (resolved.toLowerCase().endsWith('.md')) {
    const slug = state.bySource.get(resolved)
    if (slug) {
      if (anchor) state.anchorChecks.push({ from: sourceRel, target: slug, anchor })
      return `${slug}.html${suffix}`
    }
  }
  const abs = join(ROOT, ...resolved.split('/'))
  if (existsSync(abs)) {
    const lst = lstatSync(abs)
    const blocked =
      resolved === '' ||
      resolved === 'site/dist' ||
      resolved.startsWith('site/dist/') ||
      lst.isSymbolicLink() ||
      resolved.split('/').some((seg) => seg.startsWith('.') && seg !== '.github') ||
      (!lst.isDirectory() && !isCopyableFile(resolved))
    if (blocked) {
      state.deadLinks.push(`${sourceRel} → ${raw} (copie refusée : ${resolved})`)
      return '#'
    }
    copyPath(resolved)
    return `${encodeURI(resolved)}${lst.isDirectory() && !resolved.endsWith('/') ? '/' : ''}${suffix}`
  }
  state.deadLinks.push(`${sourceRel} → ${raw} (introuvable : ${resolved})`)
  return '#'
}

// ---------- Markdown : inline ----------

function findLabelEnd(text, openIdx) {
  let depth = 0
  let i = openIdx
  while (i < text.length) {
    const c = text[i]
    if (c === '`') {
      const run = /^`+/.exec(text.slice(i))[0].length
      const close = text.indexOf('`'.repeat(run), i + run)
      i = close < 0 ? i + run : close + run
      continue
    }
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === '[') depth += 1
    if (c === ']') {
      depth -= 1
      if (depth === 0) return i
    }
    i += 1
  }
  return -1
}

function findDestEnd(text, openIdx) {
  let depth = 0
  let i = openIdx
  while (i < text.length) {
    const c = text[i]
    if (c === '\\') {
      i += 2
      continue
    }
    if (c === '(') depth += 1
    if (c === ')') {
      depth -= 1
      if (depth === 0) return i
    }
    i += 1
  }
  return -1
}

function parseLink(text, openIdx) {
  const labelEnd = findLabelEnd(text, openIdx)
  if (labelEnd < 0 || text[labelEnd + 1] !== '(') return null
  const destEnd = findDestEnd(text, labelEnd + 1)
  if (destEnd < 0) return null
  const inside = text.slice(labelEnd + 2, destEnd).trim()
  let dest = ''
  if (inside.startsWith('<')) {
    const gt = inside.indexOf('>')
    dest = gt < 0 ? inside.slice(1) : inside.slice(1, gt)
  } else {
    dest = inside.split(/\s+/)[0] ?? ''
  }
  return { label: text.slice(openIdx + 1, labelEnd), dest, end: destEnd + 1 }
}

function renderText(text) {
  let s = escapeHtml(text)
  s = s
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(?<![\w])__([^_]+)__(?![\w])/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, '<em>$1</em>')
    .replace(/(?<![\w])_([^_]+)_(?![\w])/g, '<em>$1</em>')
  s = s.replace(/https?:\/\/[^\s<]+/g, (url) => {
    let u = url
    let trail = ''
    while (u && '.,;:!?'.includes(u.at(-1))) {
      trail = u.at(-1) + trail
      u = u.slice(0, -1)
    }
    while (u.endsWith(')') && u.split('(').length - 1 < u.split(')').length - 1) {
      trail = `)${trail}`
      u = u.slice(0, -1)
    }
    return `<a href="${escapeAttr(u)}">${u}</a>${trail}`
  })
  return s
}

function renderInline(text, ctx) {
  const tokens = []
  let buf = ''
  const flush = () => {
    if (buf) {
      tokens.push({ raw: false, text: buf })
      buf = ''
    }
  }
  const pushRaw = (html) => {
    flush()
    tokens.push({ raw: true, html })
  }
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (c === '`') {
      const run = /^`+/.exec(text.slice(i))[0].length
      const close = text.indexOf('`'.repeat(run), i + run)
      if (close >= 0) {
        flush()
        let code = text.slice(i + run, close).replace(/\n/g, ' ')
        if (code.length > 1 && code.startsWith(' ') && code.endsWith(' ') && code.trim() !== '') {
          code = code.slice(1, -1)
        }
        pushRaw(`<code>${escapeHtml(code)}</code>`)
        i = close + run
        continue
      }
    }
    if (c === '!' && text[i + 1] === '[') {
      const link = parseLink(text, i + 1)
      if (link) {
        flush()
        const src = resolveHref(link.dest, ctx.source, true)
        pushRaw(`<img src="${escapeAttr(src)}" alt="${escapeAttr(plainText(link.label))}" loading="lazy" decoding="async">`)
        i = link.end
        continue
      }
    }
    if (c === '[' && ctx.inlineDepth < 3) {
      const link = parseLink(text, i)
      if (link) {
        flush()
        const href = resolveHref(link.dest, ctx.source, false)
        ctx.inlineDepth += 1
        const label = renderInline(link.label, ctx)
        ctx.inlineDepth -= 1
        pushRaw(`<a href="${escapeAttr(href)}">${label}</a>`)
        i = link.end
        continue
      }
    }
    if (c === '<') {
      const m = /^<((?:[A-Za-z][A-Za-z0-9+.-]*:[^>\s]*)|(?:[^>\s@]+@[^>\s@]+\.[^>\s@]+))>/.exec(
        text.slice(i),
      )
      if (m) {
        flush()
        const target = m[1].includes(':') ? m[1] : `mailto:${m[1]}`
        if (!/^(mailto:|tel:)/i.test(target)) state.externalLinks += 1
        pushRaw(`<a href="${escapeAttr(target)}">${escapeHtml(m[1])}</a>`)
        i += m[0].length
        continue
      }
    }
    if (c === '\\' && i + 1 < text.length && '\\`[]()*#+-.!<>_~|'.includes(text[i + 1])) {
      buf += text[i + 1]
      i += 2
      continue
    }
    buf += c
    i += 1
  }
  flush()
  const parts = tokens.map((t, idx) => (t.raw ? `\uE000${idx}\uE001` : t.text))
  let rendered = renderText(parts.join(''))
  rendered = rendered.replace(/\uE000(\d+)\uE001/g, (whole, idx) => {
    const token = tokens[Number(idx)]
    return token && token.raw ? token.html : whole
  })
  return rendered
}

// ---------- Markdown : blocs ----------

function indentOf(line) {
  let col = 0
  for (const ch of line) {
    if (ch === ' ') col += 1
    else if (ch === '\t') col += 4 - (col % 4)
    else break
  }
  return col
}

function sliceColumns(line, cols) {
  let col = 0
  let i = 0
  while (i < line.length && col < cols) {
    if (line[i] === ' ') {
      col += 1
      i += 1
    } else if (line[i] === '\t') {
      const w = 4 - (col % 4)
      col += w
      i += 1
    } else break
  }
  return line.slice(i)
}

function matchListItem(line) {
  const m = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+)(.*)$/.exec(line)
  if (!m) return null
  const indent = indentOf(line)
  const marker = m[2]
  const spaceCount = m[3].split('').reduce((n, ch) => n + (ch === '\t' ? 4 : 1), 0)
  const ordered = /\d/.test(marker)
  const contentIndent = indent + marker.length + (spaceCount > 4 ? 1 : spaceCount)
  return {
    indent,
    marker,
    ordered,
    number: ordered ? Number.parseInt(marker, 10) : null,
    contentIndent,
    content: m[4],
  }
}

const RE_FENCE = /^\s{0,3}(`{3,}|~{3,})\s*([^\s`~]*).*$/
const RE_ATX = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/
const RE_HR = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const RE_QUOTE = /^\s{0,3}> ?(.*)$/

function isTableSeparator(line) {
  if (!line.includes('-')) return false
  const cells = splitRow(line)
  return cells.length > 0 && cells.every((c) => /^:?-{1,}:?$/.test(c.trim()))
}

function splitRow(line) {
  const trimmed = line.trim()
  const body = trimmed.startsWith('|') ? trimmed.slice(1) : trimmed
  const endBody = body.endsWith('|') && !body.endsWith('\\|') ? body.slice(0, -1) : body
  const cells = []
  let cur = ''
  let inCode = 0
  for (let i = 0; i < endBody.length; i += 1) {
    const c = endBody[i]
    if (c === '\\' && endBody[i + 1] === '|') {
      cur += '|'
      i += 1
      continue
    }
    if (c === '`') {
      inCode = inCode === 0 ? 1 : 0
      cur += c
      continue
    }
    if (c === '|' && inCode === 0) {
      cells.push(cur.trim())
      cur = ''
      continue
    }
    cur += c
  }
  cells.push(cur.trim())
  return cells
}

function isBlockStart(lines, i) {
  const line = lines[i]
  if (RE_FENCE.test(line) || RE_ATX.test(line) || RE_HR.test(line) || RE_QUOTE.test(line)) return true
  if (matchListItem(line)) return true
  if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) return true
  return false
}

function headingHtml(level, rawText, ctx) {
  const text = plainText(rawText)
  const id = ctx.slugger.slug(text)
  ctx.headings.push({ level, id, text })
  return `<h${level} id="${escapeAttr(id)}">${renderInline(rawText.trim(), ctx)}</h${level}>`
}

function renderList(lines, start, ctx) {
  const first = matchListItem(lines[start])
  const baseIndent = first.indent
  const items = []
  let i = start
  while (i < lines.length) {
    const m = matchListItem(lines[i])
    if (!m) break
    if (items.length > 0) {
      if (m.ordered !== first.ordered) break
      if (m.indent < baseIndent - 2) break
      if (m.indent >= first.contentIndent && m.indent > baseIndent + 2) break
    }
    const contentIndent = m.contentIndent
    const itemLines = [m.content]
    i += 1
    while (i < lines.length) {
      const line = lines[i]
      if (!line.trim()) {
        let j = i + 1
        while (j < lines.length && !lines[j].trim()) j += 1
        if (j >= lines.length) {
          i = j
          break
        }
        if (indentOf(lines[j]) >= contentIndent) {
          for (let k = i; k < j; k += 1) itemLines.push('')
          i = j
          continue
        }
        break
      }
      const ind = indentOf(line)
      if (ind >= contentIndent) {
        itemLines.push(sliceColumns(line, contentIndent))
        i += 1
        continue
      }
      if (matchListItem(line)) break
      if (isBlockStart(lines, i)) break
      itemLines.push(line.trim())
      i += 1
    }
    items.push(itemLines)
  }
  const tag = first.ordered ? 'ol' : 'ul'
  const startAttr = first.ordered && first.number !== 1 ? ` start="${first.number}"` : ''
  const rendered = items.map((itemLines) => {
    let checkbox = ''
    let cls = ''
    const task = /^\[( |x|X)\]\s+(.*)$/.exec(itemLines[0] ?? '')
    if (task) {
      const checked = task[1].toLowerCase() === 'x' ? ' checked' : ''
      checkbox = `<input type="checkbox" disabled${checked} aria-label="${checked ? 'Terminé' : 'À faire'}"> `
      cls = ' class="task"'
      itemLines[0] = task[2]
    }
    let inner = renderBlocks(itemLines, ctx)
    if (checkbox) {
      inner = inner.startsWith('<p>') ? `<p>${checkbox}${inner.slice(3)}` : `${checkbox}${inner}`
    }
    return `<li${cls}>${inner}</li>`
  })
  return { html: `<${tag}${startAttr}>\n${rendered.join('\n')}\n</${tag}>`, next: i }
}

function renderBlocks(lines, ctx) {
  const out = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (!line.trim()) {
      i += 1
      continue
    }
    const fence = RE_FENCE.exec(line)
    if (fence) {
      const marker = fence[1]
      const lang = fence[2]
      const body = []
      i += 1
      while (i < lines.length) {
        const close = new RegExp(`^\\s{0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`)
        if (close.test(lines[i])) {
          i += 1
          break
        }
        body.push(lines[i])
        i += 1
      }
      const cls = lang ? ` class="language-${escapeAttr(lang)}"` : ''
      out.push(`<pre><code${cls}>${escapeHtml(body.join('\n'))}${body.length ? '\n' : ''}</code></pre>`)
      continue
    }
    const atx = RE_ATX.exec(line)
    if (atx) {
      out.push(headingHtml(atx[1].length, atx[2], ctx))
      i += 1
      continue
    }
    if (RE_HR.test(line)) {
      out.push('<hr>')
      i += 1
      continue
    }
    if (RE_QUOTE.test(line)) {
      const inner = []
      while (i < lines.length) {
        const q = RE_QUOTE.exec(lines[i])
        if (!q) break
        inner.push(q[1])
        i += 1
      }
      out.push(`<blockquote>\n${renderBlocks(inner, ctx)}\n</blockquote>`)
      continue
    }
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitRow(line)
      const separators = splitRow(lines[i + 1])
      const aligns = separators.map((c) => {
        const t = c.trim()
        if (t.startsWith(':') && t.endsWith(':')) return 'center'
        if (t.endsWith(':')) return 'right'
        return null
      })
      const colCount = separators.length
      const cell = (text, tagName, idx) => {
        const a = aligns[idx] ? ` style="text-align:${aligns[idx]}"` : ''
        return `<${tagName}${a}>${renderInline(text, ctx)}</${tagName}>`
      }
      const rows = []
      i += 2
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        rows.push(splitRow(lines[i]))
        i += 1
      }
      const headHtml = `<tr>${header.slice(0, colCount).map((c, idx) => cell(c, 'th', idx)).join('')}</tr>`
      const bodyHtml = rows
        .map((r) => `<tr>${Array.from({ length: colCount }, (_, idx) => cell(r[idx] ?? '', 'td', idx)).join('')}</tr>`)
        .join('\n')
      out.push(`<div class="table-wrap"><table>\n<thead>${headHtml}</thead>\n<tbody>\n${bodyHtml}\n</tbody></table></div>`)
      continue
    }
    if (matchListItem(line)) {
      const list = renderList(lines, i, ctx)
      out.push(list.html)
      i = list.next
      continue
    }
    // Paragraphe (avec titres soulignés style setext s'ils apparaissent).
    const para = []
    let setextLevel = 0
    while (i < lines.length) {
      const l = lines[i]
      if (!l.trim()) break
      if (para.length > 0) {
        if (/^\s{0,3}=+\s*$/.test(l)) {
          setextLevel = 1
          i += 1
          break
        }
        if (/^\s{0,3}-+\s*$/.test(l)) {
          setextLevel = 2
          i += 1
          break
        }
        if (isBlockStart(lines, i)) break
      }
      para.push(l.trim())
      i += 1
    }
    if (setextLevel > 0) {
      out.push(headingHtml(setextLevel, para.join(' '), ctx))
    } else if (para.length > 0) {
      out.push(`<p>${renderInline(para.join(' '), ctx)}</p>`)
    }
  }
  return out.join('\n')
}

function renderMarkdown(text, ctx) {
  return renderBlocks(text.replace(/\r\n?/g, '\n').split('\n'), ctx)
}

// ---------- gabarit ----------

function pageTemplate({ title, currentSlug, labels, toc, content, sourceLabel }) {
  const nav = MANIFEST.categories
    .map((cat) => {
      const items = cat.pages
        .map((slug) => {
          const label = escapeHtml(labels.get(slug) ?? slug)
          const current = slug === currentSlug ? ' aria-current="page"' : ''
          return `<li><a href="${slug}.html"${current}>${label}</a></li>`
        })
        .join('\n')
      return `<h2>${escapeHtml(cat.label)}</h2>\n<ul>\n${items}\n</ul>`
    })
    .join('\n')
  const tocHtml =
    toc && toc.length >= 2
      ? `\n<nav class="toc" aria-label="Sur cette page">\n<p>Sur cette page</p>\n<ul>\n${toc
          .map(
            (h) =>
              `<li${h.level === 3 ? ' class="lvl3"' : ''}><a href="#${escapeAttr(h.id)}">${escapeHtml(h.text)}</a></li>`,
          )
          .join('\n')}\n</ul>\n</nav>\n`
      : ''
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — ${escapeHtml(MANIFEST.title)}</title>
<meta name="description" content="Documentation de Coffre, gestionnaire de mots de passe local-first.">
<link rel="stylesheet" href="style.css">
<link rel="icon" href="favicon.svg">
</head>
<body>
<a class="skip" href="#contenu">Aller au contenu</a>
<header class="site">
<a href="index.html">${escapeHtml(MANIFEST.title)}</a>
<span>Coffre — gestionnaire de mots de passe local-first, sans télémétrie.</span>
</header>
<div class="layout">
<nav class="side" aria-label="Documentation">
<h2><a href="index.html">Accueil</a></h2>
${nav}
</nav>
<main id="contenu">
<article>
${tocHtml}${content}
<footer class="source">Source dans le dépôt : <code>${escapeHtml(sourceLabel)}</code>. Page générée par <code>bun run docs:build</code> — ne pas la modifier directement.</footer>
</article>
</main>
</div>
</body>
</html>
`
}

// ---------- serveur local (option) ----------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json',
}

function serve(port) {
  const server = createServer((req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '')
      if (rel === '') rel = 'index.html'
      const abs = join(DIST_DIR, ...rel.split('/'))
      if (!(abs === DIST_DIR || abs.startsWith(DIST_DIR + sep)) || !existsSync(abs)) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
        res.end('Page introuvable.\n')
        return
      }
      const info = statSync(abs)
      let file = abs
      if (info.isDirectory()) {
        file = join(abs, 'index.html')
        if (!existsSync(file)) {
          res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
          res.end('Page introuvable.\n')
          return
        }
      }
      const ext = file.slice(file.lastIndexOf('.')).toLowerCase()
      res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream' })
      res.end(readFileSync(file))
    } catch {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' })
      res.end('Erreur interne.\n')
    }
  })
  server.listen(port, '127.0.0.1', () => {
    console.log(`Documentation servie sur http://127.0.0.1:${port}/ (Ctrl+C pour arrêter)`)
  })
}

// ---------- construction ----------

function main() {
  const errors = []
  const slugs = new Set()
  for (const page of MANIFEST.pages) {
    if (slugs.has(page.slug)) errors.push(`Slug en double : ${page.slug}`)
    slugs.add(page.slug)
    if (!existsSync(join(ROOT, ...page.source.split('/')))) {
      errors.push(`Source absente : ${page.source}`)
    }
  }
  for (const cat of MANIFEST.categories) {
    for (const slug of cat.pages) {
      if (!slugs.has(slug)) errors.push(`Catégorie « ${cat.label} » : page inconnue ${slug}`)
    }
  }
  const categorized = new Set(MANIFEST.categories.flatMap((c) => c.pages))
  for (const slug of slugs) {
    if (!categorized.has(slug)) errors.push(`Page hors catégorie : ${slug}`)
  }
  // Invariant O01 : tout document de docs/ est publié, pour que les liens
  // internes des documents pointent toujours vers une page du site.
  for (const name of readdirSync(join(ROOT, 'docs')).sort()) {
    if (name.endsWith('.md') && !state.bySource.has(`docs/${name}`)) {
      errors.push(`Document non publié (à ajouter à site/site.json) : docs/${name}`)
    }
  }
  if (errors.length > 0) {
    console.error(errors.join('\n'))
    process.exit(1)
  }

  rmSync(DIST_DIR, { recursive: true, force: true })
  mkdirSync(DIST_DIR, { recursive: true })
  copyFileSync(join(SITE_DIR, 'style.css'), join(DIST_DIR, 'style.css'))
  if (existsSync(join(ROOT, 'public', 'favicon.svg'))) {
    copyFileSync(join(ROOT, 'public', 'favicon.svg'), join(DIST_DIR, 'favicon.svg'))
  }

  const rendered = []
  const idsBySlug = new Map()
  for (const page of MANIFEST.pages) {
    const ctx = { source: page.source, slug: page.slug, slugger: new Slugger(), headings: [], inlineDepth: 0 }
    const text = readFileSync(join(ROOT, ...page.source.split('/')), 'utf8')
    const content = renderMarkdown(text, ctx)
    const title = page.label ?? ctx.headings.find((h) => h.level === 1)?.text ?? page.slug
    const navTitle = ctx.headings.find((h) => h.level === 1)?.text ?? page.slug
    idsBySlug.set(page.slug, new Set(ctx.headings.map((h) => h.id)))
    rendered.push({
      page,
      title,
      navTitle: page.label ?? navTitle,
      content,
      toc: ctx.headings.filter((h) => h.level === 2 || h.level === 3),
    })
  }
  const labels = new Map(rendered.map((r) => [r.page.slug, r.navTitle]))

  for (const r of rendered) {
    const html = pageTemplate({
      title: r.title,
      currentSlug: r.page.slug,
      labels,
      toc: r.toc,
      content: r.content,
      sourceLabel: r.page.source,
    })
    writeFileSync(join(DIST_DIR, `${r.page.slug}.html`), html)
  }

  // Page d’accueil : les cinq gestes de la fiche O01, en liens vers les
  // sections existantes (aucun contenu dupliqué).
  const themesHtml = MANIFEST.themes
    .map((theme) => {
      const items = theme.links
        .map((link) => {
          if (link.anchor) {
            state.anchorChecks.push({ from: 'site/site.json (accueil)', target: link.page, anchor: link.anchor })
          }
          const href = `${link.page}.html${link.anchor ? `#${link.anchor}` : ''}`
          return `<li><a href="${escapeAttr(href)}">${escapeHtml(link.label)}</a></li>`
        })
        .join('\n')
      return `<section class="theme">\n<h2>${escapeHtml(theme.title)}</h2>\n<p>${escapeHtml(theme.text)}</p>\n<ul>\n${items}\n</ul>\n</section>`
    })
    .join('\n')
  const catsHtml = MANIFEST.categories
    .map((cat) => {
      const items = cat.pages
        .map((slug) => `<li><a href="${slug}.html">${escapeHtml(labels.get(slug) ?? slug)}</a></li>`)
        .join('\n')
      return `<section class="cat">\n<h2>${escapeHtml(cat.label)}</h2>\n<ul>\n${items}\n</ul>\n</section>`
    })
    .join('\n')
  const indexContent = `<h1>${escapeHtml(MANIFEST.title)}</h1>
<p>Coffre est un gestionnaire de mots de passe local-first : vos secrets restent
chiffrés sur votre appareil, sans compte ni serveur Coffre. Cette documentation
est générée automatiquement depuis les fichiers Markdown du dépôt — elle ne
contient aucun texte divergent qui devrait être maintenu séparément.</p>
<p>Aucun traceur, aucune police externe, aucun JavaScript : chaque page est un
fichier HTML statique, lisible hors ligne une fois le site téléchargé.</p>
${themesHtml}
${catsHtml}`
  writeFileSync(
    join(DIST_DIR, 'index.html'),
    pageTemplate({
      title: MANIFEST.title,
      currentSlug: null,
      labels,
      toc: null,
      content: indexContent,
      sourceLabel: 'site/site.json + les Markdown du dépôt',
    }),
  )
  // Vérification des liens internes : fichiers copiés et ancres de titres.
  for (const check of state.anchorChecks) {
    const ids = idsBySlug.get(check.target)
    let anchor = check.anchor
    try {
      anchor = decodeURIComponent(anchor)
    } catch {
      anchor = check.anchor
    }
    if (!ids || !ids.has(anchor)) {
      state.deadLinks.push(`${check.from} → ${check.target}.html#${check.anchor} (ancre absente)`)
    }
  }
  if (state.deadLinks.length > 0 || state.externalAssets.length > 0) {
    console.error('Liens du site invalides :')
    for (const d of [...state.deadLinks, ...state.externalAssets.map((a) => `ressource externe : ${a}`)]) {
      console.error(`- ${d}`)
    }
    process.exit(1)
  }

  console.log(
    `Documentation générée : ${rendered.length} pages + accueil dans site/dist ` +
      `(${state.copiedFiles.size} fichiers copiés, ${state.externalLinks} liens externes de contenu, ` +
      `${state.anchorChecks.length} ancres vérifiées, aucun lien mort).`,
  )

  if (process.argv.includes('--serve')) {
    const portArg = process.argv.find((a) => a.startsWith('--port='))
    const port = portArg ? Number(portArg.slice('--port='.length)) : 4173
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      console.error('--port invalide')
      process.exit(1)
    }
    serve(port)
  }
}

main()