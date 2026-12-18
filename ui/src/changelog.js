/**
 * The app's own changelog, bundled at build time from the repo's CHANGELOG.md
 * — so "What's New" works offline and always matches the build it ships in.
 *
 * The release workflow (.github/scripts/release_notes.py) prepends a section
 * per release, in this shape:
 *
 *   ## 1.0.37 — 2026-12-16
 *   - A user-facing change, with **bold**, `code` and [links](https://…)
 *     continuation lines indented under their bullet
 */
import raw from '../../CHANGELOG.md?raw'

/** Negative, zero or positive, like a sort comparator: '1.0.9' < '1.0.10'. */
export const compareVersions = (a, b) => {
  const pa = String(a).replace(/^v/, '').split('.').map(Number)
  const pb = String(b).replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0)
    if (diff !== 0) return diff
  }
  return 0
}

/** [{ version, date, items: [markdown string] }], newest first. */
export function parseChangelog(text) {
  const entries = []
  let entry = null
  for (const line of text.split(/\r?\n/)) {
    const head = line.match(/^##\s+v?(\d+(?:\.\d+)*)\s*(?:[—–-]\s*(.+))?$/)
    if (head) {
      entry = { version: head[1], date: head[2]?.trim() || '', items: [] }
      entries.push(entry)
    } else if (!entry) {
      continue
    } else if (/^[-*]\s+/.test(line)) {
      entry.items.push(line.replace(/^[-*]\s+/, '').trim())
    } else if (/^\s+\S/.test(line) && entry.items.length) {
      entry.items[entry.items.length - 1] += ' ' + line.trim()
    }
  }
  return entries.sort((a, b) => compareVersions(b.version, a.version))
}

export const changelog = parseChangelog(raw)

/** Entries newer than `from` up to and including `to`, newest first. */
export const entriesBetween = (from, to) =>
  changelog.filter(e => compareVersions(e.version, from) > 0 && compareVersions(e.version, to) <= 0)

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * One changelog line as HTML: `code`, **bold** and [text](https://…) links,
 * everything else escaped. Links carry data-href rather than href so a click
 * can be sent to the system browser instead of navigating the app window.
 */
export function renderInline(md) {
  return escapeHtml(md)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a data-href="$2" href="#">$1</a>')
}
