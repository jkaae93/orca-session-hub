// Pure issue & document key extraction, normalization, and session-to-item matching logic.
import type { IssueKind, IssueRef, MatchSource } from './protocol'

export interface ExtractedIssue {
  id: string
  kind: IssueKind
  key: string
  repo: string | null
  url: string | null
  /** Optional fallback title inferred from URL slug before external lookup. */
  inferredTitle?: string | null
  /** Confluence numeric page id when kind === 'confluence'. */
  confluencePageId?: string | null
  source: MatchSource
}

/** Universal technical abbreviations that should not be mistaken for Jira keys. */
const UNIVERSAL_JIRA_DENYLIST = new Set([
  'UTF',
  'SHA',
  'MD',
  'HTTP',
  'HTTPS',
  'TLS',
  'SSL',
  'AES',
  'RSA',
  'ISO',
  'RFC',
  'ANSI',
  'POSIX',
  'JSON',
  'YAML',
  'HTML',
  'CSS',
  'SQL',
  'ID',
  'PR',
  'MR',
  'UI',
  'UX',
  'OS',
  'IP',
  'TCP',
  'UDP',
  'DNS',
  'EOF',
  'ERR',
  'OK',
  'TODO',
  'FIXME',
  'STEP',
  'PHASE',
  'PART',
  'DOC'
])

const SOURCE_RANK: Record<MatchSource, number> = {
  manual: 5,
  session: 4,
  linked: 3,
  branch: 2,
  workspace: 1
}

export function parsePrefixList(raw: string): Set<string> | null {
  const keys = raw
    .split(/[,\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z][A-Z0-9]{0,15}$/.test(s))
  return keys.length > 0 ? new Set(keys) : null
}

/** Backward-compatible alias for Jira project filter parsing. */
export const parseProjectFilter = parsePrefixList

export function canonicalJiraId(key: string): string {
  return `jira:${key.toUpperCase()}`
}

export function canonicalGithubId(repo: string | null, number: number): string {
  return repo ? `gh:${repo.toLowerCase()}#${number}` : `gh:#${number}`
}

export function canonicalConfluenceId(pageId: string): string {
  return `conf:${pageId}`
}

export function canonicalDocId(key: string): string {
  return `doc:${key.toUpperCase()}`
}

export function formatGithubKey(repo: string | null, number: number): string {
  return repo ? `${repo}#${number}` : `#${number}`
}

function cleanUrl(raw: string): string {
  return raw.replace(/[),.;\]>]+$/, '')
}

function decodeSlugTitle(slug: string | undefined): string | null {
  if (!slug) return null
  try {
    const decoded = decodeURIComponent(slug.replace(/\+/g, ' ')).replace(/[-_]+/g, ' ').trim()
    return decoded.length > 0 ? decoded : null
  } catch {
    return null
  }
}

export function buildConfluenceUrl(baseUrl: string | null | undefined, pageId: string): string | null {
  const trimmed = (baseUrl ?? '').trim().replace(/\/+$/, '')
  if (!trimmed) return null
  return `${trimmed}/pages/viewpage.action?pageId=${pageId}`
}

export function extractConfluencePageId(urlOrKey: string): string | null {
  const fromSpaces = /\/spaces\/[^/\s]+\/pages\/(\d+)/i.exec(urlOrKey)
  if (fromSpaces) return fromSpaces[1]
  const fromQuery = /[?&]pageId=(\d+)/i.exec(urlOrKey)
  if (fromQuery) return fromQuery[1]
  const fromPrefix = /^(?:CONF-|page:)(\d+)$/i.exec(urlOrKey.trim())
  if (fromPrefix) return fromPrefix[1]
  return null
}

export function extractIssuesFromText(
  text: string,
  options: {
    source: MatchSource
    defaultRepo?: string | null
    allowedJiraProjects?: Set<string> | null
    ignoredPrefixes?: Set<string> | null
    docIdPrefixes?: Set<string> | null
    confluenceBaseUrl?: string | null
    allowBareHash?: boolean
  }
): ExtractedIssue[] {
  if (!text) return []
  const found: ExtractedIssue[] = []
  const {
    source,
    defaultRepo = null,
    allowedJiraProjects = null,
    ignoredPrefixes = null,
    docIdPrefixes = null,
    confluenceBaseUrl = null,
    allowBareHash = false
  } = options

  // 1. Explicit Jira URLs: https://<site>/browse/KEY-123
  const jiraUrlRe = /https?:\/\/[^\s/]+\/browse\/([A-Z][A-Z0-9]{1,15}-\d+)/gi
  for (const m of text.matchAll(jiraUrlRe)) {
    const key = m[1].toUpperCase()
    found.push({
      id: canonicalJiraId(key),
      kind: 'jira',
      key,
      repo: null,
      url: cleanUrl(m[0]),
      source
    })
  }

  // 2. Confluence URLs: /wiki/spaces/<SPACE>/pages/<ID>(/<slug>)? or viewpage.action?pageId=<ID>
  const confSpacesRe = /https?:\/\/[^\s/]+(?:\/wiki)?\/spaces\/([A-Za-z0-9_~-]+)\/pages\/(\d+)(?:\/([^\s?#)\]]+))?/gi
  for (const m of text.matchAll(confSpacesRe)) {
    const pageId = m[2]
    const slug = m[3]
    found.push({
      id: canonicalConfluenceId(pageId),
      kind: 'confluence',
      key: `CONF-${pageId}`,
      repo: null,
      url: cleanUrl(m[0]),
      inferredTitle: decodeSlugTitle(slug),
      confluencePageId: pageId,
      source
    })
  }

  const confViewRe = /https?:\/\/[^\s/]+(?:\/wiki)?\/pages\/viewpage\.action\?[^\s#)\]]*pageId=(\d+)[^\s#)\]]*/gi
  for (const m of text.matchAll(confViewRe)) {
    const pageId = m[1]
    found.push({
      id: canonicalConfluenceId(pageId),
      kind: 'confluence',
      key: `CONF-${pageId}`,
      repo: null,
      url: cleanUrl(m[0]),
      confluencePageId: pageId,
      source
    })
  }

  // Explicit CONF-123456 references
  const confKeyRe = /(?:^|[^A-Za-z0-9_-])CONF-(\d{4,15})(?=$|[^A-Za-z0-9_-])/gi
  for (const m of text.matchAll(confKeyRe)) {
    const pageId = m[1]
    found.push({
      id: canonicalConfluenceId(pageId),
      kind: 'confluence',
      key: `CONF-${pageId}`,
      repo: null,
      url: buildConfluenceUrl(confluenceBaseUrl, pageId),
      confluencePageId: pageId,
      source
    })
  }

  // 3. Notion & Google Docs URLs
  const notionRe = /https?:\/\/(?:www\.notion\.so|[A-Za-z0-9-]+\.notion\.site)\/([^\s?#)\]]+)/gi
  for (const m of text.matchAll(notionRe)) {
    const url = cleanUrl(m[0])
    const seg = m[1].split('/').filter(Boolean).pop() ?? 'Notion'
    const idTail = seg.slice(-8)
    const slug = seg.replace(/-[0-9a-f]{32}$/i, '')
    found.push({
      id: `doc:notion:${idTail.toLowerCase()}`,
      kind: 'doc',
      key: `Notion:${idTail}`,
      repo: null,
      url,
      inferredTitle: decodeSlugTitle(slug) ?? 'Notion Document',
      source
    })
  }

  const gdocRe = /https?:\/\/docs\.google\.com\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]+)/gi
  for (const m of text.matchAll(gdocRe)) {
    const url = cleanUrl(m[0])
    const docType = m[1].toLowerCase()
    const docId = m[2]
    const label =
      docType === 'spreadsheets' ? 'Google Sheet' : docType === 'presentation' ? 'Google Slides' : 'Google Doc'
    found.push({
      id: `doc:gdoc:${docId}`,
      kind: 'doc',
      key: `${label}:${docId.slice(0, 6)}`,
      repo: null,
      url,
      inferredTitle: label,
      source
    })
  }

  // 4. Explicit GitHub issue/PR URLs
  const ghUrlRe = /https?:\/\/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/(issues|pull)\/(\d+)/gi
  for (const m of text.matchAll(ghUrlRe)) {
    const repo = m[1]
    const kind: IssueKind = m[2].toLowerCase() === 'pull' ? 'github-pr' : 'github-issue'
    const num = Number(m[3])
    found.push({
      id: canonicalGithubId(repo, num),
      kind,
      key: formatGithubKey(repo, num),
      repo,
      url: cleanUrl(m[0]),
      source
    })
  }

  // 5. Explicit owner/repo#123 references
  const ghFullRefRe = /(?:^|[\s([{"'])([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)\b/g
  for (const m of text.matchAll(ghFullRefRe)) {
    const repo = m[1]
    const num = Number(m[2])
    found.push({
      id: canonicalGithubId(repo, num),
      kind: 'github-issue',
      key: formatGithubKey(repo, num),
      repo,
      url: `https://github.com/${repo}/issues/${num}`,
      source
    })
  }

  // 6. Custom document ID prefixes (e.g. RFC-12, C-16, REQ-MOB-060)
  if (docIdPrefixes && docIdPrefixes.size > 0) {
    const docKeyRe =
      /(?:^|[^A-Za-z0-9_-])([A-Za-z][A-Za-z0-9]{0,15})(?:-([A-Za-z]{2,8}))?-(\d{1,7})(?=$|[^A-Za-z0-9_-])/g
    for (const m of text.matchAll(docKeyRe)) {
      const prefix = m[1].toUpperCase()
      if (!docIdPrefixes.has(prefix)) continue
      const mid = m[2] ? `-${m[2].toUpperCase()}` : ''
      const key = `${prefix}${mid}-${m[3]}`
      found.push({
        id: canonicalDocId(key),
        kind: 'doc',
        key,
        repo: null,
        url: null,
        source
      })
    }
  }

  // 7. Bare Jira keys: KEY-123
  const jiraKeyRe = /(?:^|[^A-Za-z0-9_-])([A-Za-z][A-Za-z0-9]{1,15})-(\d{1,7})(?=$|[^A-Za-z0-9_-])/g
  for (const m of text.matchAll(jiraKeyRe)) {
    const prefix = m[1].toUpperCase()
    const num = m[2]
    if (prefix === 'CONF') continue
    if (docIdPrefixes?.has(prefix)) continue
    if (ignoredPrefixes?.has(prefix)) continue
    if (allowedJiraProjects) {
      if (!allowedJiraProjects.has(prefix)) continue
    } else if (UNIVERSAL_JIRA_DENYLIST.has(prefix) || prefix.length < 2) {
      continue
    }
    const key = `${prefix}-${num}`
    found.push({
      id: canonicalJiraId(key),
      kind: 'jira',
      key,
      repo: null,
      url: null,
      source
    })
  }

  // 8. Bare #123 references (only when explicitly enabled or cued by issue/pr keywords)
  if (allowBareHash && defaultRepo) {
    const bareHashRe = /(?:^|[\s([{"':])#(\d{1,6})\b/g
    for (const m of text.matchAll(bareHashRe)) {
      const num = Number(m[1])
      if (num <= 0) continue
      found.push({
        id: canonicalGithubId(defaultRepo, num),
        kind: 'github-issue',
        key: formatGithubKey(defaultRepo, num),
        repo: defaultRepo,
        url: `https://github.com/${defaultRepo}/issues/${num}`,
        source
      })
    }
  } else if (defaultRepo) {
    const cuedHashRe = /\b(?:issue|issues|pr|pull|fixes|closes|resolves)\s+#(\d{1,6})\b/gi
    for (const m of text.matchAll(cuedHashRe)) {
      const num = Number(m[1])
      if (num <= 0) continue
      const isPr = /\b(?:pr|pull)\b/i.test(m[0])
      found.push({
        id: canonicalGithubId(defaultRepo, num),
        kind: isPr ? 'github-pr' : 'github-issue',
        key: formatGithubKey(defaultRepo, num),
        repo: defaultRepo,
        url: `https://github.com/${defaultRepo}/${isPr ? 'pull' : 'issues'}/${num}`,
        source
      })
    }
  }

  return mergeExtractedIssues(found)
}

export function parseManualIssueInput(
  raw: string,
  options?: {
    defaultRepo?: string | null
    confluenceBaseUrl?: string | null
    docIdPrefixes?: Set<string> | null
  } | string | null
): ExtractedIssue | null {
  const opts =
    typeof options === 'string' || options === null || options === undefined
      ? { defaultRepo: options ?? null, confluenceBaseUrl: null, docIdPrefixes: null }
      : options
  const trimmed = raw.trim()
  if (!trimmed) return null

  const extracted = extractIssuesFromText(trimmed, {
    source: 'manual',
    defaultRepo: opts.defaultRepo ?? null,
    allowedJiraProjects: null,
    docIdPrefixes: opts.docIdPrefixes ?? null,
    confluenceBaseUrl: opts.confluenceBaseUrl ?? null,
    allowBareHash: true
  })
  if (extracted.length > 0) return extracted[0]

  // Allow page:<id> shorthand for Confluence
  const confPage = /^page:(\d{4,15})$/i.exec(trimmed)
  if (confPage) {
    const pageId = confPage[1]
    return {
      id: canonicalConfluenceId(pageId),
      kind: 'confluence',
      key: `CONF-${pageId}`,
      repo: null,
      url: buildConfluenceUrl(opts.confluenceBaseUrl, pageId),
      confluencePageId: pageId,
      source: 'manual'
    }
  }

  // Allow bare #123 even without a default repo when pinned manually
  const bareNum = /^#?(\d{1,6})$/.exec(trimmed)
  if (bareNum) {
    const num = Number(bareNum[1])
    if (num > 0) {
      return {
        id: canonicalGithubId(opts.defaultRepo ?? null, num),
        kind: 'github-issue',
        key: formatGithubKey(opts.defaultRepo ?? null, num),
        repo: opts.defaultRepo ?? null,
        url: opts.defaultRepo ? `https://github.com/${opts.defaultRepo}/issues/${num}` : null,
        source: 'manual'
      }
    }
  }

  // Allow explicit KEY-123 (or C-16 / RFC-12) when typed manually
  const explicitKey = /^([A-Za-z][A-Za-z0-9]{0,15})(?:-([A-Za-z]{2,8}))?-(\d{1,7})$/.exec(trimmed)
  if (explicitKey) {
    const prefix = explicitKey[1].toUpperCase()
    const mid = explicitKey[2] ? `-${explicitKey[2].toUpperCase()}` : ''
    const key = `${prefix}${mid}-${explicitKey[3]}`
    const isDoc = Boolean(opts.docIdPrefixes?.has(prefix)) || prefix.length === 1 || Boolean(mid)
    return {
      id: isDoc ? canonicalDocId(key) : canonicalJiraId(key),
      kind: isDoc ? 'doc' : 'jira',
      key,
      repo: null,
      url: null,
      source: 'manual'
    }
  }

  // Allow any generic https:// document URL (e.g. Figma, internal wiki, Linear)
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    const url = cleanUrl(trimmed)
    try {
      const parsed = new URL(url)
      const tail = parsed.pathname.split('/').filter(Boolean).pop() ?? parsed.hostname
      return {
        id: `doc:url:${url}`,
        kind: 'doc',
        key: parsed.hostname.replace(/^www\./, ''),
        repo: null,
        url,
        inferredTitle: decodeSlugTitle(tail) ?? url,
        source: 'manual'
      }
    } catch {
      return null
    }
  }

  return null
}

export function mergeExtractedIssues(items: ExtractedIssue[]): ExtractedIssue[] {
  const map = new Map<string, ExtractedIssue>()
  for (const item of items) {
    const existing = map.get(item.id)
    if (!existing) {
      map.set(item.id, item)
      continue
    }
    const bestSource =
      SOURCE_RANK[item.source] > SOURCE_RANK[existing.source] ? item.source : existing.source
    const bestKind: IssueKind =
      existing.kind === 'github-pr' || item.kind === 'github-pr' ? 'github-pr' : existing.kind
    map.set(item.id, {
      ...existing,
      kind: bestKind,
      url: existing.url ?? item.url,
      repo: existing.repo ?? item.repo,
      inferredTitle: existing.inferredTitle ?? item.inferredTitle,
      confluencePageId: existing.confluencePageId ?? item.confluencePageId,
      source: bestSource
    })
  }
  return [...map.values()].sort((a, b) => SOURCE_RANK[b.source] - SOURCE_RANK[a.source])
}

export function toUnenrichedIssueRef(item: ExtractedIssue): IssueRef {
  return {
    id: item.id,
    kind: item.kind,
    key: item.key,
    repo: item.repo,
    title: item.inferredTitle ?? null,
    status: null,
    statusCategory: 'unknown',
    assignee: null,
    url: item.url,
    source: item.source
  }
}

export function parseGithubRepoFromRemoteUrl(remoteUrl: string | null | undefined): string | null {
  if (!remoteUrl) return null
  const ssh = /github\.com[:/]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i.exec(remoteUrl.trim())
  return ssh ? ssh[1] : null
}
