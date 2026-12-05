// Collects sessions from Orca Host API + CLI and enriches Jira/GitHub issues with TTL caching.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import type { OrcaWorkerApi } from 'orca/worker'
import { getStrings, resolveLocale, type Locale } from './i18n'
import {
  canonicalGithubId,
  extractConfluencePageId,
  extractIssuesFromText,
  formatGithubKey,
  mergeExtractedIssues,
  parseGithubRepoFromRemoteUrl,
  parseManualIssueInput,
  parsePrefixList,
  toUnenrichedIssueRef,
  type ExtractedIssue
} from './matcher'
import type {
  DashboardSnapshot,
  IssueGroup,
  IssueRef,
  IssueStatusCategory,
  QuickAgentOption,
  SessionRecord,
  SessionState,
  WorkspaceRecord
} from './protocol'

const COMMAND_TIMEOUT_MS = 12_000
const FETCH_TIMEOUT_MS = 10_000
const MAX_ENRICH_PER_CYCLE = 16
const MAX_LAST_MESSAGE_LEN = 140

export interface CollectorConfig {
  locale?: Locale
  jiraProjectKeys: string
  ignoredKeyPrefixes: string
  docIdPrefixes: string
  jiraSiteId: string
  enableJiraLookup: boolean
  enableGithubLookup: boolean
  enableConfluenceLookup: boolean
  confluenceBaseUrl: string
  quickLaunchAgents: string
  enableCliEnrichment: boolean
  includeDoneSessions: boolean
  cacheTtlMs: number
}

export interface ConfluenceAuth {
  baseUrl: string
  email: string | null
  apiToken: string | null
}

export interface CachedIssueMeta {
  fetchedAt: number
  title: string | null
  status: string | null
  statusCategory: IssueStatusCategory
  assignee: string | null
  url: string | null
  kind?: IssueRef['kind']
}

export type ManualPinsMap = Record<string, string[]>

export interface ExecRunner {
  (cmd: string, args: string[], cwd?: string): Promise<string>
}

interface HostWorkspace {
  id: string
  kind: 'worktree' | 'folder'
  name: string
  project?: string | null
  projectId?: string | null
  path: string
  branch: string | null
  hostId: string | null
  status?: {
    state?: string
    unread?: boolean
    terminalCount?: number
    lastActivityAt?: number | null
  }
}

interface HostAgent {
  terminalId: string | null
  title: string | null
  agent: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  stateStartedAt: number
  sessionId?: string | null
  task?: { title: string } | null
}

interface CliAgentRow {
  orcaSessionId?: string | null
  kind?: 'chat' | 'terminal'
  agent?: string | null
  state?: string | null
  worktreeId?: string | null
  workspace?: string | null
  repo?: string | null
  paneKey?: string | null
  title?: string | null
  lastAssistantMessage?: string | null
  updatedAt?: number | null
}

interface CliWorktreeRow {
  workspaceKind?: 'git' | 'folder'
  worktreeId?: string
  repoId?: string
  repo?: string
  path?: string
  branch?: string | null
  displayName?: string | null
  workspaceStatus?: string | null
  comment?: string | null
  isActive?: boolean
  isPinned?: boolean
  isArchived?: boolean
  unread?: boolean
  liveTerminalCount?: number
  lastActivityAt?: number | null
  identity?: { key?: string } | null
  linkedIssue?: number | null
  linkedPR?: number | null
  linkedItems?: unknown[]
  agents?: {
    paneKey?: string | null
    address?: string | null
    orcaSessionId?: string | null
    state?: string | null
    agentType?: string | null
    prompt?: string | null
    taskTitle?: string | null
    displayName?: string | null
    conversationName?: string | null
    lastAssistantMessage?: string | null
    updatedAt?: number | null
  }[]
}

interface CliRepoRow {
  id?: string
  path?: string
  displayName?: string
  gitRemoteIdentity?: {
    canonicalKey?: string | null
    remoteUrl?: string | null
  } | null
}

export function resolveOrcaBinary(): string {
  const fromEnv = process.env.ORCA_CLI_COMMAND?.trim()
  if (fromEnv) return fromEnv
  const macAppBin = '/Applications/Orca.app/Contents/Resources/bin/orca'
  if (existsSync(macAppBin)) return macAppBin
  return 'orca'
}

export function defaultExec(cmd: string, args: string[], cwd?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { cwd, timeout: COMMAND_TIMEOUT_MS, maxBuffer: 6 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) reject(new Error((stderr || error.message).trim().split('\n')[0]))
        else resolve(stdout)
      }
    )
  })
}

function normalizeState(raw: string | null | undefined): SessionState {
  if (raw === 'working' || raw === 'blocked' || raw === 'waiting' || raw === 'done') return raw
  if (raw === 'idle') return 'done'
  return 'unknown'
}

function normalizeBranch(branch: string | null | undefined): string | null {
  if (!branch) return null
  return branch.replace(/^refs\/heads\//, '')
}

function truncate(text: string | null | undefined, maxLen: number): string | null {
  if (!text) return null
  const singleLine = text.replace(/\s+/g, ' ').trim()
  if (!singleLine) return null
  return singleLine.length <= maxLen ? singleLine : `${singleLine.slice(0, maxLen - 1)}…`
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function parseGithubRepoFromRepoRow(row: CliRepoRow): string | null {
  const canonical = row.gitRemoteIdentity?.canonicalKey
  if (canonical && canonical.toLowerCase().startsWith('github.com/')) {
    return canonical.slice('github.com/'.length)
  }
  return parseGithubRepoFromRemoteUrl(row.gitRemoteIdentity?.remoteUrl)
}

function extractFromLinkedItems(
  worktree: CliWorktreeRow,
  defaultRepo: string | null,
  matcherOpts: {
    allowedJiraProjects: Set<string> | null
    ignoredPrefixes: Set<string> | null
    docIdPrefixes: Set<string> | null
    confluenceBaseUrl: string
  }
): ExtractedIssue[] {
  const items: ExtractedIssue[] = []
  if (typeof worktree.linkedPR === 'number' && worktree.linkedPR > 0) {
    items.push({
      id: canonicalGithubId(defaultRepo, worktree.linkedPR),
      kind: 'github-pr',
      key: formatGithubKey(defaultRepo, worktree.linkedPR),
      repo: defaultRepo,
      url: defaultRepo ? `https://github.com/${defaultRepo}/pull/${worktree.linkedPR}` : null,
      source: 'linked'
    })
  }
  if (typeof worktree.linkedIssue === 'number' && worktree.linkedIssue > 0) {
    items.push({
      id: canonicalGithubId(defaultRepo, worktree.linkedIssue),
      kind: 'github-issue',
      key: formatGithubKey(defaultRepo, worktree.linkedIssue),
      repo: defaultRepo,
      url: defaultRepo ? `https://github.com/${defaultRepo}/issues/${worktree.linkedIssue}` : null,
      source: 'linked'
    })
  }
  for (const entry of worktree.linkedItems ?? []) {
    if (typeof entry === 'string') {
      items.push(
        ...extractIssuesFromText(entry, {
          source: 'linked',
          defaultRepo,
          ...matcherOpts,
          allowBareHash: true
        })
      )
      continue
    }
    if (entry && typeof entry === 'object') {
      const obj = entry as Record<string, unknown>
      const textParts = [obj.url, obj.key, obj.title]
        .filter((v): v is string => typeof v === 'string' && v.length > 0)
        .join(' ')
      if (textParts) {
        items.push(
          ...extractIssuesFromText(textParts, {
            source: 'linked',
            defaultRepo,
            ...matcherOpts,
            allowBareHash: true
          })
        )
      }
    }
  }
  return mergeExtractedIssues(items)
}

function jiraCategory(categoryKey: string | undefined, statusName: string | undefined): IssueStatusCategory {
  if (categoryKey === 'done') return 'done'
  if (categoryKey === 'indeterminate') return 'in-progress'
  if (categoryKey === 'new') return 'todo'
  const lower = (statusName ?? '').toLowerCase()
  if (lower.includes('done') || lower.includes('완료') || lower.includes('closed')) return 'done'
  if (lower.includes('progress') || lower.includes('진행') || lower.includes('review')) return 'in-progress'
  return 'unknown'
}

function githubCategory(state: string | undefined, isDraft?: boolean): IssueStatusCategory {
  const upper = (state ?? '').toUpperCase()
  if (upper === 'MERGED' || upper === 'CLOSED') return 'done'
  if (upper === 'OPEN') return isDraft ? 'todo' : 'in-progress'
  return 'unknown'
}

async function fetchJiraMeta(
  orcaBin: string,
  key: string,
  jiraSiteId: string,
  exec: ExecRunner
): Promise<CachedIssueMeta | null> {
  try {
    const args = ['jira', 'issue', key, '--json']
    if (jiraSiteId.trim()) args.splice(3, 0, '--site', jiraSiteId.trim())
    const out = await exec(orcaBin, args)
    const parsed = parseJsonSafe<{
      ok?: boolean
      result?: {
        title?: string
        url?: string
        status?: { name?: string; categoryKey?: string }
        assignee?: { displayName?: string } | null
      }
    }>(out)
    const r = parsed?.result
    if (!parsed?.ok || !r) return null
    return {
      fetchedAt: Date.now(),
      title: r.title ?? null,
      status: r.status?.name ?? null,
      statusCategory: jiraCategory(r.status?.categoryKey, r.status?.name),
      assignee: r.assignee?.displayName ?? null,
      url: r.url ?? null,
      kind: 'jira'
    }
  } catch {
    return null
  }
}

function inferConfluenceApiBase(url: string | null, configuredBaseUrl: string): string | null {
  const configured = configuredBaseUrl.trim().replace(/\/+$/, '')
  if (configured) return configured
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.pathname.startsWith('/wiki/') || parsed.pathname === '/wiki'
      ? `${parsed.origin}/wiki`
      : parsed.origin
  } catch {
    return null
  }
}

async function fetchConfluenceMeta(
  issue: ExtractedIssue,
  auth: ConfluenceAuth | undefined,
  fetcher: typeof fetch = fetch,
  locale: Locale = 'en'
): Promise<CachedIssueMeta | null> {
  if (!auth?.apiToken) return null
  const pageId = issue.confluencePageId ?? extractConfluencePageId(issue.url ?? issue.key)
  if (!pageId) return null
  const apiBase = inferConfluenceApiBase(issue.url, auth.baseUrl)
  if (!apiBase) return null

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (auth.email) {
    headers.Authorization = `Basic ${Buffer.from(`${auth.email}:${auth.apiToken}`).toString('base64')}`
  } else {
    headers.Authorization = `Bearer ${auth.apiToken}`
  }

  try {
    const res = await fetcher(
      `${apiBase}/rest/api/content/${encodeURIComponent(pageId)}?expand=space,version`,
      { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }
    )
    if (!res.ok) return null
    const data = (await res.json()) as {
      title?: string
      status?: string
      space?: { key?: string; name?: string }
      version?: { by?: { displayName?: string } }
      _links?: { base?: string; webui?: string }
    }
    if (!data?.title) return null
    const t = getStrings(locale)
    const spaceLabel = data.space?.key ?? data.space?.name ?? null
    const statusText =
      data.status === 'draft'
        ? t.confStatusDraft
        : data.status === 'archived'
          ? t.confStatusArchived
          : spaceLabel
            ? t.confStatusSpaceDoc(spaceLabel)
            : t.confStatusPublished
    const statusCategory: IssueStatusCategory =
      data.status === 'draft' ? 'in-progress' : data.status === 'archived' ? 'done' : 'done'
    const webUrl =
      data._links?.base && data._links?.webui
        ? `${data._links.base.replace(/\/+$/, '')}${data._links.webui}`
        : issue.url
    return {
      fetchedAt: Date.now(),
      title: data.title,
      status: statusText,
      statusCategory,
      assignee: data.version?.by?.displayName ?? null,
      url: webUrl ?? null,
      kind: 'confluence'
    }
  } catch {
    return null
  }
}

function parseConfiguredQuickAgents(raw: string): QuickAgentOption[] {
  return raw
    .split(/[,\s]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((id) => ({
      id,
      name: id.charAt(0).toUpperCase() + id.slice(1)
    }))
}

async function resolveQuickLaunchAgents(
  config: CollectorConfig,
  exec: ExecRunner,
  orcaBin: string
): Promise<QuickAgentOption[]> {
  const configured = parseConfiguredQuickAgents(config.quickLaunchAgents)
  if (configured.length > 0) return configured

  if (config.enableCliEnrichment) {
    try {
      const out = await exec(orcaBin, ['agent', 'installed', '--json'])
      const parsed = parseJsonSafe<{
        ok?: boolean
        result?: { agents?: { id?: string; name?: string }[] }
      }>(out)
      const list = (parsed?.result?.agents ?? [])
        .filter((a): a is { id: string; name: string } => Boolean(a.id && a.name && a.id !== 'claude-agent-teams'))
        .slice(0, 5)
      if (list.length > 0) return list
    } catch {
      // Fallback below.
    }
  }

  return [
    { id: 'claude', name: 'Claude' },
    { id: 'codex', name: 'Codex' }
  ]
}

async function fetchGithubMeta(
  issue: ExtractedIssue,
  cwd: string | undefined,
  exec: ExecRunner
): Promise<CachedIssueMeta | null> {
  const numMatch = /#(\d+)$/.exec(issue.key)
  if (!numMatch) return null
  const num = numMatch[1]
  const repoArgs = issue.repo ? ['--repo', issue.repo] : []
  if (!issue.repo && !cwd) return null

  const tryPr = async (): Promise<CachedIssueMeta | null> => {
    try {
      const out = await exec(
        'gh',
        ['pr', 'view', num, ...repoArgs, '--json', 'number,title,state,isDraft,url,assignees'],
        cwd
      )
      const data = parseJsonSafe<{
        title?: string
        state?: string
        isDraft?: boolean
        url?: string
        assignees?: { login?: string; name?: string }[]
      }>(out)
      if (!data?.title) return null
      const statusLabel = data.isDraft ? 'DRAFT' : (data.state ?? 'OPEN')
      return {
        fetchedAt: Date.now(),
        title: data.title,
        status: statusLabel,
        statusCategory: githubCategory(data.state, data.isDraft),
        assignee: data.assignees?.[0]?.name || data.assignees?.[0]?.login || null,
        url: data.url ?? issue.url,
        kind: 'github-pr'
      }
    } catch {
      return null
    }
  }

  const tryIssue = async (): Promise<CachedIssueMeta | null> => {
    try {
      const out = await exec(
        'gh',
        ['issue', 'view', num, ...repoArgs, '--json', 'number,title,state,url,assignees'],
        cwd
      )
      const data = parseJsonSafe<{
        title?: string
        state?: string
        url?: string
        assignees?: { login?: string; name?: string }[]
      }>(out)
      if (!data?.title) return null
      return {
        fetchedAt: Date.now(),
        title: data.title,
        status: data.state ?? 'OPEN',
        statusCategory: githubCategory(data.state),
        assignee: data.assignees?.[0]?.name || data.assignees?.[0]?.login || null,
        url: data.url ?? issue.url,
        kind: 'github-issue'
      }
    } catch {
      return null
    }
  }

  if (issue.kind === 'github-pr') {
    return (await tryPr()) ?? (await tryIssue())
  }
  return (await tryIssue()) ?? (await tryPr())
}

export function buildIssueGroups(sessions: SessionRecord[]): IssueGroup[] {
  const map = new Map<string, { issue: IssueRef; sessions: SessionRecord[] }>()
  for (const session of sessions) {
    for (const issue of session.issues) {
      const existing = map.get(issue.id)
      if (!existing) {
        map.set(issue.id, { issue, sessions: [session] })
      } else {
        existing.sessions.push(session)
        if (!existing.issue.title && issue.title) {
          existing.issue = issue
        }
      }
    }
  }
  const stateOrder: Record<SessionState, number> = {
    blocked: 0,
    waiting: 1,
    working: 2,
    done: 3,
    unknown: 4
  }
  return [...map.values()]
    .map((group) => ({
      issue: group.issue,
      sessions: [...group.sessions].sort(
        (a, b) => stateOrder[a.state] - stateOrder[b.state] || b.updatedAt - a.updatedAt
      )
    }))
    .sort((a, b) => {
      const aActive = a.sessions.some((s) => s.state === 'working' || s.state === 'waiting' || s.state === 'blocked')
      const bActive = b.sessions.some((s) => s.state === 'working' || s.state === 'waiting' || s.state === 'blocked')
      if (aActive !== bActive) return aActive ? -1 : 1
      return b.sessions.length - a.sessions.length || a.issue.key.localeCompare(b.issue.key)
    })
}

export async function collectDashboard(
  orca: OrcaWorkerApi,
  config: CollectorConfig,
  manualPins: ManualPinsMap,
  issueCache: Record<string, CachedIssueMeta>,
  deps?: {
    exec?: ExecRunner
    orcaBin?: string
    confluenceAuth?: ConfluenceAuth
    fetcher?: typeof fetch
  }
): Promise<{ snapshot: DashboardSnapshot; nextCache: Record<string, CachedIssueMeta> }> {
  const exec = deps?.exec ?? defaultExec
  const orcaBin = deps?.orcaBin ?? resolveOrcaBinary()
  const locale: Locale = config.locale ?? resolveLocale('auto')
  const t = getStrings(locale)
  const warnings: string[] = []
  const allowedJira = parsePrefixList(config.jiraProjectKeys)
  const ignoredPrefixes = parsePrefixList(config.ignoredKeyPrefixes)
  const docIdPrefixes = parsePrefixList(config.docIdPrefixes)
  const matcherOpts = {
    allowedJiraProjects: allowedJira,
    ignoredPrefixes,
    docIdPrefixes,
    confluenceBaseUrl: config.confluenceBaseUrl
  }

  // 1. Always read workspaces & agents from Host API first (works offline and in tests).
  let hostWorkspaces: HostWorkspace[] = []
  try {
    const res = (await orca.host.call('workspace.list', { includeStatus: true })) as {
      workspaces?: HostWorkspace[]
    }
    hostWorkspaces = res.workspaces ?? []
  } catch (e) {
    warnings.push(t.workspaceLoadFailed((e as Error).message))
  }

  const hostAgentsByWorkspace = new Map<string, HostAgent[]>()
  await Promise.all(
    hostWorkspaces.map(async (ws) => {
      try {
        const res = (await orca.host.call('agents.list', { workspaceId: ws.id })) as {
          agents?: HostAgent[]
        }
        hostAgentsByWorkspace.set(ws.id, res.agents ?? [])
      } catch {
        // Ignore individual workspace read failures.
      }
    })
  )

  // 2. Optionally enrich from Orca CLI (adds chat sessions, lastAssistantMessage, linkedItems, GitHub remotes).
  let cliAgents: CliAgentRow[] = []
  let cliWorktrees: CliWorktreeRow[] = []
  let cliRepos: CliRepoRow[] = []

  const quickAgentsPromise = resolveQuickLaunchAgents(config, exec, orcaBin)

  if (config.enableCliEnrichment) {
    const [agentOut, psOut, repoOut] = await Promise.all([
      exec(orcaBin, ['agent', 'list', '--json']).catch(() => ''),
      exec(orcaBin, ['worktree', 'ps', '--json']).catch(() => ''),
      exec(orcaBin, ['repo', 'list', '--json']).catch(() => '')
    ])
    const parsedAgents = parseJsonSafe<{ ok?: boolean; result?: { agents?: CliAgentRow[] } }>(agentOut)
    if (parsedAgents?.ok && parsedAgents.result?.agents) cliAgents = parsedAgents.result.agents

    const parsedPs = parseJsonSafe<{ ok?: boolean; result?: { worktrees?: CliWorktreeRow[] } }>(psOut)
    if (parsedPs?.ok && parsedPs.result?.worktrees) cliWorktrees = parsedPs.result.worktrees

    const parsedRepos = parseJsonSafe<{ ok?: boolean; result?: { repos?: CliRepoRow[] } }>(repoOut)
    if (parsedRepos?.ok && parsedRepos.result?.repos) cliRepos = parsedRepos.result.repos
  }

  // Build lookup indexes
  const repoGithubById = new Map<string, string>()
  const repoGithubByPath = new Map<string, string>()
  for (const r of cliRepos) {
    const ghRepo = parseGithubRepoFromRepoRow(r)
    if (!ghRepo) continue
    if (r.id) repoGithubById.set(r.id, ghRepo)
    if (r.path) repoGithubByPath.set(r.path, ghRepo)
  }

  const hostWsById = new Map<string, HostWorkspace>()
  const hostWsByPath = new Map<string, HostWorkspace>()
  for (const ws of hostWorkspaces) {
    hostWsById.set(ws.id, ws)
    hostWsByPath.set(ws.path, ws)
  }

  const cliWtById = new Map<string, CliWorktreeRow>()
  const cliWtByPath = new Map<string, CliWorktreeRow>()
  const psAgentByPane = new Map<
    string,
    NonNullable<CliWorktreeRow['agents']>[number] & { worktree: CliWorktreeRow }
  >()
  for (const wt of cliWorktrees) {
    if (wt.worktreeId) cliWtById.set(wt.worktreeId, wt)
    if (wt.path) cliWtByPath.set(wt.path, wt)
    for (const a of wt.agents ?? []) {
      if (a.paneKey) psAgentByPane.set(a.paneKey, { ...a, worktree: wt })
    }
  }

  // Merge sessions from CLI + Host API without duplicates
  interface RawSession {
    record: Omit<SessionRecord, 'issues'>
    promptText: string
    taskTitle: string | null
    defaultRepo: string | null
    worktreeRow: CliWorktreeRow | null
  }

  const rawById = new Map<string, RawSession>()
  const seenTerminalIds = new Set<string>()
  const seenSessionIds = new Set<string>()

  // 2a. Start with CLI agents (richest metadata: chats + terminals + paneKey + lastAssistantMessage)
  for (const row of cliAgents) {
    const wt = row.worktreeId ? (cliWtById.get(row.worktreeId) ?? null) : null
    const psAgent = row.paneKey ? psAgentByPane.get(row.paneKey) : undefined
    const hostWs =
      (wt?.path ? hostWsByPath.get(wt.path) : undefined) ??
      (row.worktreeId ? hostWsById.get(row.worktreeId) : undefined)

    const terminalId =
      psAgent?.address && psAgent.address.startsWith('term_') ? psAgent.address : null
    const id = row.orcaSessionId
      ? `orca_session_id:${row.orcaSessionId}`
      : row.paneKey
        ? `pane:${row.paneKey}`
        : terminalId ?? `cli:${row.worktreeId ?? ''}:${row.title ?? ''}`

    const defaultRepo =
      (wt?.repoId ? repoGithubById.get(wt.repoId) : undefined) ??
      (wt?.path ? repoGithubByPath.get(wt.path) : undefined) ??
      (hostWs?.path ? repoGithubByPath.get(hostWs.path) : undefined) ??
      null

    const workspaceId = hostWs?.id ?? row.worktreeId ?? null
    const title =
      row.title?.trim() ||
      psAgent?.conversationName?.trim() ||
      psAgent?.taskTitle?.trim() ||
      psAgent?.displayName?.trim() ||
      t.agentSessionFallback(row.agent ?? 'agent')

    if (terminalId) seenTerminalIds.add(terminalId)
    if (row.orcaSessionId) seenSessionIds.add(row.orcaSessionId)

    rawById.set(id, {
      record: {
        id,
        orcaSessionId: row.orcaSessionId ?? null,
        terminalId,
        paneKey: row.paneKey ?? null,
        kind: row.kind === 'chat' ? 'chat' : 'terminal',
        agent: row.agent ?? psAgent?.agentType ?? 'unknown',
        title,
        state: normalizeState(row.state ?? psAgent?.state),
        updatedAt: row.updatedAt ?? psAgent?.updatedAt ?? Date.now(),
        workspaceId,
        workspaceName: hostWs?.name ?? wt?.displayName ?? row.workspace ?? '-',
        repoName: hostWs?.project ?? wt?.repo ?? row.repo ?? '-',
        workspacePath: hostWs?.path ?? wt?.path ?? null,
        branch: normalizeBranch(hostWs?.branch ?? wt?.branch),
        lastMessage: truncate(row.lastAssistantMessage ?? psAgent?.lastAssistantMessage, MAX_LAST_MESSAGE_LEN)
      },
      promptText: psAgent?.prompt ?? '',
      taskTitle: psAgent?.taskTitle ?? null,
      defaultRepo,
      worktreeRow: wt
    })
  }

  // 2b. Add any Host API agents not already covered by CLI list (e.g. offline/tests or newly started terminals)
  const cliChatAgentsByWorkspacePath = new Map<string, Set<string>>()
  for (const r of rawById.values()) {
    if (r.record.kind !== 'chat' || !r.record.workspacePath) continue
    const setForWs = cliChatAgentsByWorkspacePath.get(r.record.workspacePath) ?? new Set<string>()
    setForWs.add(r.record.agent)
    cliChatAgentsByWorkspacePath.set(r.record.workspacePath, setForWs)
  }

  for (const ws of hostWorkspaces) {
    const wt = cliWtByPath.get(ws.path) ?? cliWtById.get(ws.id) ?? null
    const defaultRepo =
      (wt?.repoId ? repoGithubById.get(wt.repoId) : undefined) ??
      repoGithubByPath.get(ws.path) ??
      null
    const cliChatAgents = cliChatAgentsByWorkspacePath.get(ws.path)

    for (const a of hostAgentsByWorkspace.get(ws.id) ?? []) {
      if (a.terminalId && seenTerminalIds.has(a.terminalId)) continue
      if (a.sessionId && seenSessionIds.has(a.sessionId)) continue

      // Host API `agents.list` also returns chat sessions with `terminalId: null`, `title: null`,
      // and a provider sessionId instead of `orcaSessionId`. Skip when CLI already captured that chat.
      if (!a.terminalId && !a.title && cliChatAgents?.has(a.agent ?? '')) {
        continue
      }

      // Check if an existing CLI row matches by workspace + title + agent (when terminalId wasn't attached)
      const matchedExisting = [...rawById.values()].find(
        (r) =>
          r.record.workspacePath === ws.path &&
          r.record.kind === 'terminal' &&
          r.record.agent === (a.agent ?? 'unknown') &&
          r.record.title === (a.title ?? '')
      )
      if (matchedExisting) {
        if (!matchedExisting.record.terminalId && a.terminalId) {
          matchedExisting.record.terminalId = a.terminalId
        }
        if (!matchedExisting.taskTitle && a.task?.title) {
          matchedExisting.taskTitle = a.task.title
        }
        continue
      }

      const id = a.sessionId
        ? `session:${a.sessionId}`
        : a.terminalId
          ? `terminal:${a.terminalId}`
          : `host:${ws.id}:${a.title ?? a.agent ?? 'agent'}`

      rawById.set(id, {
        record: {
          id,
          orcaSessionId: null,
          terminalId: a.terminalId,
          paneKey: null,
          kind: a.terminalId ? 'terminal' : 'chat',
          agent: a.agent ?? 'unknown',
          title: a.title?.trim() || a.task?.title?.trim() || t.agentSessionFallback(a.agent ?? 'agent'),
          state: normalizeState(a.state),
          updatedAt: a.stateStartedAt || Date.now(),
          workspaceId: ws.id,
          workspaceName: ws.name,
          repoName: ws.project ?? ws.name,
          workspacePath: ws.path,
          branch: normalizeBranch(ws.branch),
          lastMessage: null
        },
        promptText: '',
        taskTitle: a.task?.title ?? null,
        defaultRepo,
        worktreeRow: wt
      })
    }
  }

  // Count sessions per workspace to mark multi-session fallback matches accurately
  const sessionsPerWorkspace = new Map<string, number>()
  for (const item of rawById.values()) {
    const key = item.record.workspacePath ?? item.record.workspaceId ?? ''
    if (key) sessionsPerWorkspace.set(key, (sessionsPerWorkspace.get(key) ?? 0) + 1)
  }

  // 3. Extract issues per session with priority: manual > session > linked > branch/workspace
  const extractedBySession = new Map<string, ExtractedIssue[]>()
  const uniqueToEnrich = new Map<string, { issue: ExtractedIssue; cwd?: string }>()

  for (const raw of rawById.values()) {
    const { record, promptText, taskTitle, defaultRepo, worktreeRow } = raw
    const manualList: ExtractedIssue[] = []
    for (const pinnedRaw of manualPins[record.id] ?? []) {
      const parsed = parseManualIssueInput(pinnedRaw, {
        defaultRepo,
        confluenceBaseUrl: config.confluenceBaseUrl,
        docIdPrefixes
      })
      if (parsed) manualList.push(parsed)
    }

    const sessionText = [record.title, taskTitle, promptText, record.lastMessage]
      .filter((v): v is string => Boolean(v))
      .join('\n')
    const fromSession = extractIssuesFromText(sessionText, {
      source: 'session',
      defaultRepo,
      ...matcherOpts,
      allowBareHash: false
    })

    const wsKey = record.workspacePath ?? record.workspaceId ?? ''
    const isSharedWorkspace = (sessionsPerWorkspace.get(wsKey) ?? 1) > 1

    const fromLinked = worktreeRow
      ? extractFromLinkedItems(worktreeRow, defaultRepo, matcherOpts).map((i) => ({
          ...i,
          source: isSharedWorkspace ? ('workspace' as const) : ('linked' as const)
        }))
      : []

    const fromBranch = record.branch
      ? extractIssuesFromText(record.branch, {
          source: isSharedWorkspace ? 'workspace' : 'branch',
          defaultRepo,
          ...matcherOpts,
          allowBareHash: false
        })
      : []

    // If the session already has direct matches (manual or session text), avoid noisy shared-workspace guesses.
    const hasDirect = manualList.length > 0 || fromSession.length > 0
    const combined = mergeExtractedIssues(
      hasDirect && isSharedWorkspace
        ? [...manualList, ...fromSession]
        : [...manualList, ...fromSession, ...fromLinked, ...fromBranch]
    )

    extractedBySession.set(record.id, combined)
    for (const item of combined) {
      if (!uniqueToEnrich.has(item.id)) {
        uniqueToEnrich.set(item.id, { issue: item, cwd: record.workspacePath ?? undefined })
      }
    }
  }

  // 3b. Extract workspace-level linked references (even for workspaces with 0 sessions)
  const extractedByWorkspacePath = new Map<string, ExtractedIssue[]>()
  for (const wt of cliWorktrees) {
    if (wt.isArchived || !wt.path) continue
    const defaultRepo =
      (wt.repoId ? repoGithubById.get(wt.repoId) : undefined) ??
      repoGithubByPath.get(wt.path) ??
      null
    const wsLinked = extractFromLinkedItems(wt, defaultRepo, matcherOpts)
    extractedByWorkspacePath.set(wt.path, wsLinked)
    for (const item of wsLinked) {
      if (!uniqueToEnrich.has(item.id)) {
        uniqueToEnrich.set(item.id, { issue: item, cwd: wt.path })
      }
    }
  }

  // 4. Enrich uncached issues via `orca jira issue`, `gh`, and Confluence REST API with TTL caching
  const now = Date.now()
  const nextCache: Record<string, CachedIssueMeta> = { ...issueCache }
  const toFetch: { issue: ExtractedIssue; cwd?: string }[] = []

  for (const entry of uniqueToEnrich.values()) {
    const cached = nextCache[entry.issue.id]
    if (cached && now - cached.fetchedAt < config.cacheTtlMs) continue
    if (entry.issue.kind === 'jira' && !config.enableJiraLookup) continue
    if ((entry.issue.kind === 'github-issue' || entry.issue.kind === 'github-pr') && !config.enableGithubLookup) continue
    if (entry.issue.kind === 'confluence' && !config.enableConfluenceLookup) continue
    if (entry.issue.kind === 'doc') continue
    toFetch.push(entry)
  }

  await Promise.all(
    toFetch.slice(0, MAX_ENRICH_PER_CYCLE).map(async ({ issue, cwd }) => {
      const meta =
        issue.kind === 'jira'
          ? await fetchJiraMeta(orcaBin, issue.key, config.jiraSiteId, exec)
          : issue.kind === 'confluence'
            ? await fetchConfluenceMeta(issue, deps?.confluenceAuth, deps?.fetcher, locale)
            : await fetchGithubMeta(issue, cwd, exec)
      if (meta) nextCache[issue.id] = meta
    })
  )

  const enrichItem = (item: ExtractedIssue): IssueRef => {
    const base = toUnenrichedIssueRef(item)
    const meta = nextCache[item.id]
    if (!meta) return base
    return {
      ...base,
      kind: meta.kind ?? base.kind,
      title: meta.title ?? base.title,
      status: meta.status ?? base.status,
      statusCategory: meta.statusCategory,
      assignee: meta.assignee ?? base.assignee,
      url: meta.url ?? base.url
    }
  }

  // 5. Assemble final SessionRecord[], WorkspaceRecord[], and IssueGroup[]
  const stateRank: Record<SessionState, number> = {
    blocked: 0,
    waiting: 1,
    working: 2,
    done: 3,
    unknown: 4
  }

  const sessions: SessionRecord[] = []
  for (const raw of rawById.values()) {
    if (!config.includeDoneSessions && raw.record.state === 'done') continue
    const extracted = extractedBySession.get(raw.record.id) ?? []
    sessions.push({ ...raw.record, issues: extracted.map(enrichItem) })
  }

  sessions.sort((a, b) => stateRank[a.state] - stateRank[b.state] || b.updatedAt - a.updatedAt)

  // Build WorkspaceRecord[] covering all non-archived workspaces (including ones with 0 sessions)
  const sessionsByWsKey = new Map<string, SessionRecord[]>()
  for (const s of sessions) {
    const k = s.workspacePath ?? s.workspaceId ?? ''
    if (!k) continue
    const list = sessionsByWsKey.get(k) ?? []
    list.push(s)
    sessionsByWsKey.set(k, list)
  }

  const workspaceByPath = new Map<string, WorkspaceRecord>()
  for (const ws of hostWorkspaces) {
    const wt = cliWtByPath.get(ws.path) ?? cliWtById.get(ws.id)
    if (wt?.isArchived) continue
    const selector = wt?.identity?.key
      ? `identity:${wt.identity.key}`
      : ws.id.startsWith('identity:') || ws.id.startsWith('folder:') || ws.id.startsWith('id:')
        ? ws.id
        : `path:${ws.path}`
    const wsSessions = sessionsByWsKey.get(ws.path) ?? sessionsByWsKey.get(ws.id) ?? []
    const wsLinked = (extractedByWorkspacePath.get(ws.path) ?? []).map(enrichItem)

    workspaceByPath.set(ws.path, {
      id: ws.id,
      selector,
      kind: ws.kind,
      repoName: ws.project ?? wt?.repo ?? ws.name,
      name: wt?.displayName ?? ws.name,
      path: ws.path,
      branch: normalizeBranch(ws.branch ?? wt?.branch),
      workspaceStatus: wt?.workspaceStatus ?? 'in-progress',
      comment: wt?.comment ?? '',
      isActive: Boolean(wt?.isActive),
      isPinned: Boolean(wt?.isPinned),
      unread: Boolean(wt?.unread ?? ws.status?.unread),
      liveTerminalCount: wt?.liveTerminalCount ?? ws.status?.terminalCount ?? 0,
      lastActivityAt: wt?.lastActivityAt ?? ws.status?.lastActivityAt ?? null,
      linkedIssues: wsLinked,
      sessions: wsSessions
    })
  }

  for (const wt of cliWorktrees) {
    if (wt.isArchived || !wt.path || workspaceByPath.has(wt.path)) continue
    const selector = wt.identity?.key
      ? `identity:${wt.identity.key}`
      : wt.worktreeId
        ? `id:${wt.worktreeId}`
        : `path:${wt.path}`
    const wsSessions = sessionsByWsKey.get(wt.path) ?? []
    const wsLinked = (extractedByWorkspacePath.get(wt.path) ?? []).map(enrichItem)
    workspaceByPath.set(wt.path, {
      id: wt.identity?.key ? `identity:${wt.identity.key}` : (wt.worktreeId ?? wt.path),
      selector,
      kind: wt.workspaceKind === 'folder' ? 'folder' : 'worktree',
      repoName: wt.repo ?? wt.displayName ?? '-',
      name: wt.displayName ?? wt.repo ?? '-',
      path: wt.path,
      branch: normalizeBranch(wt.branch),
      workspaceStatus: wt.workspaceStatus ?? 'in-progress',
      comment: wt.comment ?? '',
      isActive: Boolean(wt.isActive),
      isPinned: Boolean(wt.isPinned),
      unread: Boolean(wt.unread),
      liveTerminalCount: wt.liveTerminalCount ?? 0,
      lastActivityAt: wt.lastActivityAt ?? null,
      linkedIssues: wsLinked,
      sessions: wsSessions
    })
  }

  const workspaces = [...workspaceByPath.values()].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1
    if (a.isActive !== b.isActive) return a.isActive ? -1 : 1
    const aWorking = a.sessions.some((s) => s.state === 'working' || s.state === 'waiting' || s.state === 'blocked')
    const bWorking = b.sessions.some((s) => s.state === 'working' || s.state === 'waiting' || s.state === 'blocked')
    if (aWorking !== bWorking) return aWorking ? -1 : 1
    if (a.unread !== b.unread) return a.unread ? -1 : 1
    if ((a.sessions.length > 0) !== (b.sessions.length > 0)) return a.sessions.length > 0 ? -1 : 1
    return (b.lastActivityAt ?? 0) - (a.lastActivityAt ?? 0) || a.repoName.localeCompare(b.repoName)
  })

  const issueGroups = buildIssueGroups(sessions)
  const unassignedCount = sessions.filter((s) => s.issues.length === 0).length
  const quickLaunchAgents = await quickAgentsPromise

  return {
    snapshot: {
      generatedAt: now,
      locale,
      workspaces,
      sessions,
      issueGroups,
      unassignedCount,
      quickLaunchAgents,
      confluenceConfigured: Boolean(deps?.confluenceAuth?.apiToken),
      confluenceBaseUrl: config.confluenceBaseUrl,
      warnings
    },
    nextCache
  }
}
