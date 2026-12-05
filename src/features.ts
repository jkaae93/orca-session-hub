// Feature collectors: session replay, orchestration inbox, git commits, and resource diagnostics.
import { defaultExec, resolveOrcaBinary, type ExecRunner } from './collectors'
import { getStrings, type Locale } from './i18n'
import { extractIssuesFromText, parsePrefixList } from './matcher'
import type {
  CommitDetail,
  CommitFileChange,
  CommitRow,
  CommitsSnapshot,
  DashboardSnapshot,
  InboxMessage,
  InboxSnapshot,
  OrchestrationWorkerRow,
  ReplayEntry,
  ReplaySnapshot,
  ResourceAlert,
  ResourceSessionRow,
  ResourceSnapshot,
  ResourceWorktreeRow
} from './protocol'

const MAX_REPLAY_TEXT = 2_400
const MAX_INBOX_BODY = 3_000
const DEFAULT_SESSION_CPU_WARN = 100
const DEFAULT_SESSION_MEM_WARN_MB = 1_024
const DEFAULT_APP_MEM_WARN_MB = 3_072

export interface ResourceThresholds {
  cpuAlertThresholdPct?: number
  sessionMemoryAlertMb?: number
  appMemoryAlertMb?: number
}

function parseJsonSafe<T>(raw: string): T | null {
  try {
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

function clip(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text
  return `${text.slice(0, maxLen - 1)}…`
}

function bytesToMb(bytes: number | null | undefined): number {
  if (!bytes || !Number.isFinite(bytes)) return 0
  return Math.round((bytes / (1024 * 1024)) * 10) / 10
}

function round1(value: number | null | undefined): number {
  if (!value || !Number.isFinite(value)) return 0
  return Math.round(value * 10) / 10
}

function resolveHandleLabel(handle: string, snapshot: DashboardSnapshot | null): string {
  if (!handle) return '-'
  if (snapshot) {
    for (const s of snapshot.sessions) {
      if (s.terminalId && s.terminalId === handle) return `${s.title} (${s.repoName})`
      if (s.orcaSessionId && `orca_session_id:${s.orcaSessionId}` === handle) {
        return `${s.title} (${s.repoName})`
      }
      if (s.id === handle) return `${s.title} (${s.repoName})`
    }
  }
  if (handle.startsWith('orca_session_id:')) return `chat:${handle.slice('orca_session_id:'.length, 'orca_session_id:'.length + 8)}`
  if (handle.startsWith('term_')) return `term:${handle.slice('term_'.length, 'term_'.length + 8)}`
  return handle
}

export async function loadReplay(
  params: {
    orcaSessionId?: string | null
    terminalId?: string | null
    title?: string
    limit?: number
  },
  deps?: { exec?: ExecRunner; orcaBin?: string; locale?: Locale }
): Promise<ReplaySnapshot> {
  const exec = deps?.exec ?? defaultExec
  const orcaBin = deps?.orcaBin ?? resolveOrcaBinary()
  const t = getStrings(deps?.locale ?? 'en')
  const limit = Math.max(10, Math.min(params.limit ?? 60, 120))
  const title = params.title ?? t.replaySessionFallback

  if (params.orcaSessionId) {
    const idArg = params.orcaSessionId.startsWith('orca_session_id:')
      ? params.orcaSessionId
      : `orca_session_id:${params.orcaSessionId}`
    try {
      const out = await exec(orcaBin, ['agent', 'read', idArg, '--json'])
      const parsed = parseJsonSafe<{
        ok?: boolean
        result?: {
          orcaSessionId?: string
          kind?: string
          agent?: string
          entries?: {
            kind?: string
            role?: string
            text?: string
            name?: string
            state?: string
          }[]
        }
      }>(out)
      const r = parsed?.result
      if (parsed?.ok && r) {
        const all = (r.entries ?? []).map((e): ReplayEntry => {
          if (e.kind === 'tool') {
            return {
              kind: 'tool',
              role: 'tool',
              text: `${e.name ?? 'tool'}${e.state ? ` (${e.state})` : ''}`,
              toolName: e.name ?? null,
              toolState: e.state ?? null
            }
          }
          return {
            kind: 'message',
            role: e.role ?? 'assistant',
            text: clip((e.text ?? '').trim(), MAX_REPLAY_TEXT)
          }
        })
        const truncated = all.length > limit
        return {
          sessionId: idArg,
          title,
          kind: r.kind ?? 'chat',
          agent: r.agent ?? 'unknown',
          entries: truncated ? all.slice(-limit) : all,
          truncated
        }
      }
    } catch (e) {
      if (!params.terminalId) {
        return {
          sessionId: idArg,
          title,
          kind: 'unknown',
          agent: 'unknown',
          entries: [],
          truncated: false,
          warning: t.replayLoadFailed((e as Error).message)
        }
      }
    }
  }

  if (params.terminalId) {
    try {
      const out = await exec(orcaBin, ['terminal', 'read', '--terminal', params.terminalId, '--screen', '--json'])
      const parsed = parseJsonSafe<{
        ok?: boolean
        result?: { text?: string; output?: string; lines?: string[] }
      }>(out)
      const text =
        parsed?.result?.text ??
        parsed?.result?.output ??
        (Array.isArray(parsed?.result?.lines) ? parsed.result.lines.join('\n') : '')
      return {
        sessionId: params.terminalId,
        title,
        kind: 'terminal',
        agent: 'terminal',
        entries: text.trim()
          ? [{ kind: 'terminal', role: 'terminal', text: clip(text.trim(), MAX_REPLAY_TEXT * 2) }]
          : [],
        truncated: false,
        warning: t.replayTerminalOnlyWarning
      }
    } catch (e) {
      return {
        sessionId: params.terminalId,
        title,
        kind: 'terminal',
        agent: 'terminal',
        entries: [],
        truncated: false,
        warning: t.replayTerminalReadFailed((e as Error).message)
      }
    }
  }

  return {
    sessionId: '',
    title,
    kind: 'unknown',
    agent: 'unknown',
    entries: [],
    truncated: false,
    warning: t.replayUnsupportedWarning
  }
}

export async function loadInbox(
  snapshot: DashboardSnapshot | null,
  limit = 40,
  deps?: { exec?: ExecRunner; orcaBin?: string; locale?: Locale }
): Promise<InboxSnapshot> {
  const exec = deps?.exec ?? defaultExec
  const orcaBin = deps?.orcaBin ?? resolveOrcaBinary()
  const t = getStrings(deps?.locale ?? snapshot?.locale ?? 'en')
  const warnings: string[] = []
  const messages: InboxMessage[] = []
  const workers: OrchestrationWorkerRow[] = []

  const [inboxRes, workersRes] = await Promise.all([
    exec(orcaBin, ['orchestration', 'inbox', '--limit', String(limit), '--full', '--json']).catch(
      (e) => {
        warnings.push(t.inboxLoadFailed((e as Error).message))
        return ''
      }
    ),
    exec(orcaBin, ['orchestration', 'worker-list', '--json']).catch(() => '')
  ])

  const parsedInbox = parseJsonSafe<{
    ok?: boolean
    result?: {
      messages?: {
        id?: string
        run_id?: string
        from_handle?: string
        to_handle?: string
        subject?: string
        body?: string
        type?: string
        thread_id?: string | null
        read?: number | boolean
        created_at?: string
      }[]
    }
  }>(inboxRes)

  for (const m of parsedInbox?.result?.messages ?? []) {
    const fromHandle = m.from_handle ?? ''
    const toHandle = m.to_handle ?? ''
    messages.push({
      id: m.id ?? `${fromHandle}:${m.created_at ?? ''}`,
      runId: m.run_id ?? 'run_unbound',
      fromHandle,
      fromLabel: resolveHandleLabel(fromHandle, snapshot),
      toHandle,
      toLabel: resolveHandleLabel(toHandle, snapshot),
      subject: m.subject ?? t.inboxNoSubject,
      body: clip((m.body ?? '').trim(), MAX_INBOX_BODY),
      type: m.type ?? 'status',
      threadId: m.thread_id ?? null,
      read: Boolean(m.read),
      createdAt: m.created_at ?? ''
    })
  }

  const parsedWorkers = parseJsonSafe<{
    ok?: boolean
    result?: {
      workers?: {
        dispatchId?: string
        dispatch_id?: string
        taskId?: string | null
        task_id?: string | null
        agent?: string
        state?: string
        terminalState?: string
        liveness?: string
        workspace?: string | null
        worktreePath?: string | null
      }[]
    }
  }>(workersRes)

  for (const w of parsedWorkers?.result?.workers ?? []) {
    workers.push({
      dispatchId: w.dispatchId ?? w.dispatch_id ?? '-',
      taskId: w.taskId ?? w.task_id ?? null,
      agent: w.agent ?? 'unknown',
      state: w.terminalState ?? w.state ?? 'unknown',
      liveness: w.liveness ?? 'unknown',
      workspace: w.workspace ?? w.worktreePath ?? null
    })
  }

  return {
    generatedAt: Date.now(),
    messages,
    workers,
    warnings
  }
}

export async function loadCommits(
  params: {
    workspacePath: string
    workspaceLabel?: string
    limit?: number
    jiraProjectKeys?: string
    ignoredKeyPrefixes?: string
    docIdPrefixes?: string
    confluenceBaseUrl?: string
  },
  deps?: { exec?: ExecRunner; locale?: Locale }
): Promise<CommitsSnapshot> {
  const exec = deps?.exec ?? defaultExec
  const t = getStrings(deps?.locale ?? 'en')
  const limit = Math.max(5, Math.min(params.limit ?? 20, 50))
  const label = params.workspaceLabel ?? params.workspacePath
  const allowedJira = parsePrefixList(params.jiraProjectKeys ?? '')
  const ignoredPrefixes = parsePrefixList(params.ignoredKeyPrefixes ?? '')
  const docIdPrefixes = parsePrefixList(params.docIdPrefixes ?? '')

  const branch = await exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], params.workspacePath)
    .then((s) => s.trim() || null)
    .catch(() => null)

  try {
    const out = await exec(
      'git',
      ['log', '-n', String(limit), '--format=%H%x1f%h%x1f%P%x1f%D%x1f%an%x1f%ad%x1f%s', '--date=format:%m-%d %H:%M'],
      params.workspacePath
    )
    const commits: CommitRow[] = []
    for (const line of out.split('\n')) {
      if (!line.trim()) continue
      const parts = line.split('\x1f')
      // Support both 7-field format (with parents & refs) and legacy 5-field mocks
      const isExtended = parts.length >= 7
      const hash = parts[0]
      const shortHash = parts[1]
      const parentsRaw = isExtended ? parts[2] : ''
      const refsRaw = isExtended ? parts[3] : ''
      const author = isExtended ? parts[4] : parts[2]
      const date = isExtended ? parts[5] : parts[3]
      const subject = isExtended ? parts[6] : parts[4]
      if (!hash) continue
      const parents = parentsRaw ? parentsRaw.trim().split(/\s+/).filter(Boolean) : []
      const refs = refsRaw
        ? refsRaw
            .split(',')
            .map((r) => r.trim().replace(/^HEAD -> /, 'HEAD:'))
            .filter(Boolean)
        : []
      const issues = extractIssuesFromText(subject ?? '', {
        source: 'session',
        allowedJiraProjects: allowedJira,
        ignoredPrefixes,
        docIdPrefixes,
        confluenceBaseUrl: params.confluenceBaseUrl ?? null,
        allowBareHash: false
      }).map((i) => i.key)
      commits.push({
        hash,
        shortHash: shortHash ?? hash.slice(0, 7),
        parents,
        refs,
        author: author ?? '-',
        date: date ?? '-',
        subject: subject ?? '',
        issues
      })
    }
    return {
      workspacePath: params.workspacePath,
      workspaceLabel: label,
      branch,
      commits
    }
  } catch (e) {
    return {
      workspacePath: params.workspacePath,
      workspaceLabel: label,
      branch,
      commits: [],
      warning: t.gitCommitsFailed((e as Error).message)
    }
  }
}

export async function loadCommitDetail(
  params: { workspacePath: string; hash: string },
  deps?: { exec?: ExecRunner }
): Promise<CommitDetail> {
  const exec = deps?.exec ?? defaultExec
  const [bodyOut, statOut, nameStatusOut, numstatOut] = await Promise.all([
    exec('git', ['show', '-s', '--format=%B', params.hash], params.workspacePath).catch(() => ''),
    exec('git', ['show', '--stat', '--format=', params.hash], params.workspacePath).catch(() => ''),
    exec('git', ['show', '--name-status', '--format=', params.hash], params.workspacePath).catch(() => ''),
    exec('git', ['show', '--numstat', '--format=', params.hash], params.workspacePath).catch(() => '')
  ])

  const statusByPath = new Map<string, string>()
  for (const line of nameStatusOut.split('\n')) {
    if (!line.trim()) continue
    const cols = line.split('\t')
    const status = (cols[0] ?? 'M').charAt(0).toUpperCase()
    const path = cols[cols.length - 1]?.trim()
    if (path) statusByPath.set(path, status)
  }

  const files: CommitFileChange[] = []
  for (const line of numstatOut.split('\n')) {
    if (!line.trim()) continue
    const cols = line.split('\t')
    if (cols.length < 3) continue
    const added = cols[0] === '-' ? null : Number(cols[0])
    const deleted = cols[1] === '-' ? null : Number(cols[1])
    const path = cols.slice(2).join('\t').trim()
    if (!path) continue
    files.push({
      status: statusByPath.get(path) ?? 'M',
      path,
      added: Number.isFinite(added) ? added : null,
      deleted: Number.isFinite(deleted) ? deleted : null
    })
  }

  return {
    hash: params.hash,
    body: clip(bodyOut.trim(), 2_500),
    stat: clip(statOut.trim(), 2_500),
    files: files.slice(0, 40)
  }
}

export async function loadResources(
  snapshot: DashboardSnapshot | null,
  deps?: { exec?: ExecRunner; orcaBin?: string; thresholds?: ResourceThresholds; locale?: Locale }
): Promise<ResourceSnapshot> {
  const exec = deps?.exec ?? defaultExec
  const orcaBin = deps?.orcaBin ?? resolveOrcaBinary()
  const t = getStrings(deps?.locale ?? snapshot?.locale ?? 'en')
  const cpuWarn = deps?.thresholds?.cpuAlertThresholdPct ?? DEFAULT_SESSION_CPU_WARN
  const memWarnMb = deps?.thresholds?.sessionMemoryAlertMb ?? DEFAULT_SESSION_MEM_WARN_MB
  const appMemWarnMb = deps?.thresholds?.appMemoryAlertMb ?? DEFAULT_APP_MEM_WARN_MB

  const sessionByPane = new Map<string, { title: string; agent: string; state: string }>()
  for (const s of snapshot?.sessions ?? []) {
    if (s.paneKey) {
      sessionByPane.set(s.paneKey, { title: s.title, agent: s.agent, state: s.state })
    }
  }

  try {
    const out = await exec(orcaBin, ['diagnostics', 'memory', '--json'])
    const parsed = parseJsonSafe<{
      ok?: boolean
      result?: {
        app?: {
          cpu?: number
          memory?: number
          main?: { memory?: number }
          renderer?: { memory?: number }
          other?: { memory?: number }
        }
        worktrees?: {
          worktreeId?: string
          worktreeName?: string
          repoName?: string
          cpu?: number
          memory?: number
          sessions?: {
            sessionId?: string
            paneKey?: string | null
            pid?: number
            cpu?: number
            memory?: number
          }[]
        }[]
      }
    }>(out)

    const r = parsed?.result
    if (!parsed?.ok || !r) {
      return {
        generatedAt: Date.now(),
        appCpu: 0,
        appMemoryMb: 0,
        appBreakdown: { mainMb: 0, rendererMb: 0, otherMb: 0 },
        totalSessionsCpu: 0,
        totalSessionsMemoryMb: 0,
        cpuAlertThresholdPct: cpuWarn,
        sessionMemoryAlertMb: memWarnMb,
        worktrees: [],
        alerts: [],
        warning: t.resParseFailed
      }
    }

    const appCpu = round1(r.app?.cpu)
    const appMemoryMb = bytesToMb(r.app?.memory)
    const appBreakdown = {
      mainMb: bytesToMb(r.app?.main?.memory),
      rendererMb: bytesToMb(r.app?.renderer?.memory),
      otherMb: bytesToMb(r.app?.other?.memory)
    }

    const alerts: ResourceAlert[] = []
    if (appMemoryMb >= appMemWarnMb) {
      alerts.push({
        level: 'warning',
        target: t.resAppTarget,
        message: t.resAppMemAlert(appMemoryMb, appMemWarnMb)
      })
    }

    let totalSessionsCpu = 0
    let totalSessionsMemoryMb = 0
    const worktrees: ResourceWorktreeRow[] = []

    for (const wt of r.worktrees ?? []) {
      const wtCpu = round1(wt.cpu)
      const wtMemoryMb = bytesToMb(wt.memory)
      totalSessionsCpu += wtCpu
      totalSessionsMemoryMb += wtMemoryMb

      const wtSessions: ResourceSessionRow[] = (wt.sessions ?? [])
        .map((s) => {
          const matched = s.paneKey ? sessionByPane.get(s.paneKey) : undefined
          const cpu = round1(s.cpu)
          const memoryMb = bytesToMb(s.memory)
          const title = matched?.title ?? `PID ${s.pid ?? '-'}`
          if (cpu >= cpuWarn) {
            alerts.push({
              level: cpu >= cpuWarn * 1.5 ? 'danger' : 'warning',
              target: title,
              message: t.resCpuAlert(cpu, s.pid ?? '-')
            })
          }
          if (memoryMb >= memWarnMb) {
            alerts.push({
              level: memoryMb >= memWarnMb * 2 ? 'danger' : 'warning',
              target: title,
              message: t.resMemAlert(memoryMb, s.pid ?? '-')
            })
          }
          return {
            paneKey: s.paneKey ?? null,
            pid: s.pid ?? 0,
            cpu,
            memoryMb,
            title,
            agent: matched?.agent ?? 'terminal',
            state: matched?.state ?? 'unknown'
          }
        })
        .sort((a, b) => b.memoryMb - a.memoryMb || b.cpu - a.cpu)

      worktrees.push({
        worktreeId: wt.worktreeId ?? wt.worktreeName ?? '-',
        repoName: wt.repoName ?? '-',
        worktreeName: wt.worktreeName ?? '-',
        cpu: wtCpu,
        memoryMb: wtMemoryMb,
        sessions: wtSessions
      })
    }

    worktrees.sort((a, b) => b.memoryMb - a.memoryMb || b.cpu - a.cpu)

    return {
      generatedAt: Date.now(),
      appCpu,
      appMemoryMb,
      appBreakdown,
      totalSessionsCpu: round1(totalSessionsCpu),
      totalSessionsMemoryMb: round1(totalSessionsMemoryMb),
      cpuAlertThresholdPct: cpuWarn,
      sessionMemoryAlertMb: memWarnMb,
      worktrees,
      alerts
    }
  } catch (e) {
    return {
      generatedAt: Date.now(),
      appCpu: 0,
      appMemoryMb: 0,
      appBreakdown: { mainMb: 0, rendererMb: 0, otherMb: 0 },
      totalSessionsCpu: 0,
      totalSessionsMemoryMb: 0,
      cpuAlertThresholdPct: cpuWarn,
      sessionMemoryAlertMb: memWarnMb,
      worktrees: [],
      alerts: [],
      warning: t.resLoadFailed((e as Error).message)
    }
  }
}
