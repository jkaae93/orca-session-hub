// Interactive Orca HTML panel client bridging the Stitch UI to the plugin worker.
import { getStrings, resolveLocale, type Locale } from './i18n'
import { renderPanelHtml, type PanelUiState, type TabKey } from './panel-render'
import type {
  ActionResult,
  CommitDetail,
  CommitsSnapshot,
  DashboardSnapshot,
  InboxSnapshot,
  ReplaySnapshot,
  ResourceSnapshot,
  SessionRecord,
  WorkspaceRecord
} from './protocol'

interface OrcaFrameBridge {
  plugin: {
    request<T = unknown>(name: string, input?: unknown, options?: { timeoutMs?: number }): Promise<T>
    on(event: string, handler: (payload: unknown) => void): { dispose(): void }
  }
  storage: {
    get(key: string): Promise<unknown>
    set(key: string, value: unknown): Promise<void>
  }
  shell: {
    openExternal(url: string): Promise<{ opened: boolean }>
  }
  on(event: string, handler: (payload: unknown) => void): { dispose(): void }
}

declare global {
  interface Window {
    orca?: OrcaFrameBridge
  }
}

const PREFS_KEY = 'panel_ui_prefs_v1'

const state: PanelUiState = {
  tab: 'workspaces',
  locale: resolveLocale('auto'),
  snapshot: null,
  loading: false,
  busy: false,
  error: null,
  dismissedAlertKey: null,
  query: '',
  stateFilter: 'all',
  repoFilter: '__all__',
  hideEmptyWorkspaces: false,
  expandedWorkspaces: {},
  managingWorkspaceId: null,
  editingSessionId: null,
  cardNotice: null,
  wsNotice: null,
  wsDrafts: {},
  pinDrafts: {},

  showConfluenceAuth: false,
  confBaseUrlDraft: '',
  confEmailDraft: '',
  confTokenDraft: '',
  confNotice: null,

  inbox: null,
  inboxLoading: false,
  inboxQuery: '',
  expandedMessageIds: {},
  readMessageIds: {},
  collapsedIssueGroups: {},

  replay: null,
  replayLoading: false,
  replaySessionId: '',
  replayShowTools: false,

  commits: null,
  commitsLoading: false,
  commitsWorkspacePath: '',
  commitDetail: null,
  commitDetailLoading: false,

  resources: null,
  resourcesLoading: false,
  collapsedResWorktrees: {}
}

const root = document.getElementById('app')!

function currentLocale(): Locale {
  return state.locale ?? state.snapshot?.locale ?? resolveLocale('auto')
}

function syncLocaleFromSnapshot(snap: DashboardSnapshot | null): void {
  if (snap?.locale) {
    state.locale = snap.locale
    document.documentElement.lang = snap.locale
  }
}

function getOrca(): OrcaFrameBridge {
  if (!window.orca) throw new Error(getStrings(currentLocale()).noFrameApi)
  return window.orca
}

function savePrefs(): void {
  const api = window.orca
  if (!api) return
  void api.storage
    .set(PREFS_KEY, {
      tab: state.tab,
      locale: state.locale,
      stateFilter: state.stateFilter,
      repoFilter: state.repoFilter,
      hideEmptyWorkspaces: state.hideEmptyWorkspaces,
      replayShowTools: state.replayShowTools
    })
    .catch(() => {})
}

function render(preserveInputAttr?: string): void {
  const prevScroll = document.getElementById('tab-scroll')?.scrollTop ?? 0
  let selectionStart: number | null = null
  let selectionEnd: number | null = null
  if (preserveInputAttr) {
    const active = document.activeElement as HTMLInputElement | null
    if (active && active.getAttribute('data-input') === preserveInputAttr) {
      selectionStart = active.selectionStart
      selectionEnd = active.selectionEnd
    }
  }

  root.innerHTML = renderPanelHtml(state)

  const nextScroll = document.getElementById('tab-scroll')
  if (nextScroll) nextScroll.scrollTop = prevScroll

  if (preserveInputAttr) {
    const restored = root.querySelector<HTMLInputElement>(`input[data-input="${preserveInputAttr}"]`)
    if (restored) {
      restored.focus()
      if (selectionStart !== null && selectionEnd !== null) {
        restored.setSelectionRange(selectionStart, selectionEnd)
      }
    }
  }
}

function findSession(id: string): SessionRecord | undefined {
  return state.snapshot?.sessions.find((s) => s.id === id)
}

function findWorkspace(id: string): WorkspaceRecord | undefined {
  return state.snapshot?.workspaces.find((w) => w.id === id)
}

async function loadDashboard(refresh: boolean): Promise<void> {
  state.loading = true
  render()
  try {
    state.snapshot = await getOrca().plugin.request<DashboardSnapshot>(
      'dashboard.load',
      { refresh },
      { timeoutMs: 60_000 }
    )
    syncLocaleFromSnapshot(state.snapshot)
    state.error = null
  } catch (e) {
    state.error = (e as Error).message
  } finally {
    state.loading = false
    render()
  }
}

async function loadInbox(): Promise<void> {
  state.inboxLoading = true
  render()
  try {
    state.inbox = await getOrca().plugin.request<InboxSnapshot>(
      'inbox.load',
      { limit: 40 },
      { timeoutMs: 30_000 }
    )
  } catch (e) {
    state.inbox = {
      generatedAt: Date.now(),
      messages: [],
      workers: [],
      warnings: [(e as Error).message]
    }
  } finally {
    state.inboxLoading = false
    render()
  }
}

async function loadReplay(session: SessionRecord): Promise<void> {
  state.replaySessionId = session.id
  state.replayLoading = true
  render()
  try {
    state.replay = await getOrca().plugin.request<ReplaySnapshot>(
      'replay.load',
      {
        orcaSessionId: session.orcaSessionId,
        terminalId: session.terminalId,
        title: session.title,
        limit: 60
      },
      { timeoutMs: 30_000 }
    )
  } catch (e) {
    state.replay = {
      sessionId: session.id,
      title: session.title,
      kind: session.kind,
      agent: session.agent,
      entries: [],
      truncated: false,
      warning: (e as Error).message
    }
  } finally {
    state.replayLoading = false
    render()
  }
}

async function loadCommits(ws: WorkspaceRecord): Promise<void> {
  state.commitsWorkspacePath = ws.path
  state.commitDetail = null
  state.commitsLoading = true
  render()
  try {
    const label = ws.repoName !== ws.name ? `${ws.repoName} / ${ws.name}` : ws.name
    state.commits = await getOrca().plugin.request<CommitsSnapshot>(
      'commits.load',
      { workspacePath: ws.path, workspaceLabel: label, limit: 20 },
      { timeoutMs: 30_000 }
    )
  } catch (e) {
    state.commits = {
      workspacePath: ws.path,
      workspaceLabel: ws.name,
      branch: ws.branch,
      commits: [],
      warning: (e as Error).message
    }
  } finally {
    state.commitsLoading = false
    render()
  }
}

async function loadCommitDetail(hash: string): Promise<void> {
  if (state.commitDetail?.hash === hash) {
    state.commitDetail = null
    render()
    return
  }
  const workspacePath = state.commits?.workspacePath
  if (!workspacePath) return
  state.commitDetailLoading = true
  render()
  try {
    state.commitDetail = await getOrca().plugin.request<CommitDetail>('commits.detail', {
      workspacePath,
      hash
    })
  } catch (e) {
    state.commitDetail = { hash, body: (e as Error).message, stat: '', files: [] }
  } finally {
    state.commitDetailLoading = false
    render()
  }
}

async function loadResources(): Promise<void> {
  state.resourcesLoading = true
  render()
  try {
    state.resources = await getOrca().plugin.request<ResourceSnapshot>(
      'resources.load',
      {},
      { timeoutMs: 30_000 }
    )
  } catch (e) {
    state.resources = {
      generatedAt: Date.now(),
      appCpu: 0,
      appMemoryMb: 0,
      appBreakdown: { mainMb: 0, rendererMb: 0, otherMb: 0 },
      totalSessionsCpu: 0,
      totalSessionsMemoryMb: 0,
      worktrees: [],
      alerts: [],
      warning: (e as Error).message
    }
  } finally {
    state.resourcesLoading = false
    render()
  }
}

function switchTab(nextTab: TabKey): void {
  state.tab = nextTab
  savePrefs()
  render()
  if (nextTab === 'messages' && !state.inbox) void loadInbox()
  if (nextTab === 'resources' && !state.resources) void loadResources()
  if (nextTab === 'commits' && !state.commits && state.snapshot?.workspaces[0]) {
    void loadCommits(state.snapshot.workspaces[0])
  }
  if (nextTab === 'replay' && !state.replay && state.snapshot?.sessions[0]) {
    void loadReplay(state.snapshot.sessions[0])
  }
}

async function refreshCurrent(): Promise<void> {
  await loadDashboard(true)
  if (state.tab === 'messages') void loadInbox()
  if (state.tab === 'resources') void loadResources()
  if (state.tab === 'commits' && state.snapshot) {
    const ws =
      state.snapshot.workspaces.find((w) => w.path === state.commitsWorkspacePath) ??
      state.snapshot.workspaces[0]
    if (ws) void loadCommits(ws)
  }
  if (state.tab === 'replay' && state.snapshot) {
    const s =
      state.snapshot.sessions.find((row) => row.id === state.replaySessionId) ??
      state.snapshot.sessions[0]
    if (s) void loadReplay(s)
  }
}

async function withBusy(fn: () => Promise<void>): Promise<void> {
  state.busy = true
  render()
  try {
    await fn()
  } finally {
    state.busy = false
    render()
  }
}

// Event delegation for clicks
root.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement | null)?.closest<HTMLElement>('[data-action]')
  if (!target) return
  const action = target.dataset.action

  if (action === 'open-external') {
    event.preventDefault()
    const url = target.dataset.url
    if (url) void getOrca().shell.openExternal(url).catch(() => {})
    return
  }

  if (action === 'switch-tab') {
    const tab = target.dataset.tab as TabKey | undefined
    if (tab) switchTab(tab)
    return
  }

  if (action === 'refresh-all') {
    void refreshCurrent()
    return
  }

  if (action === 'toggle-locale') {
    const next: Locale = currentLocale() === 'ko' ? 'en' : 'ko'
    state.locale = next
    document.documentElement.lang = next
    savePrefs()
    render()
    void (async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>(
          'settings.setLanguage',
          { language: next },
          { timeoutMs: 30_000 }
        )
        syncLocaleFromSnapshot(state.snapshot)
        render()
        if (state.tab === 'messages' && state.inbox) void loadInbox()
        if (state.tab === 'resources' && state.resources) void loadResources()
      } catch {
        // Keep optimistic locale toggle in the panel if worker update fails.
      }
    })()
    return
  }

  if (action === 'toggle-confluence-auth') {
    state.showConfluenceAuth = !state.showConfluenceAuth
    state.confNotice = null
    if (state.showConfluenceAuth && !state.confBaseUrlDraft && state.snapshot?.confluenceBaseUrl) {
      state.confBaseUrlDraft = state.snapshot.confluenceBaseUrl
    }
    render()
    return
  }

  if (action === 'clear-confluence-auth') {
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('confluence.clearAuth', {})
        state.confEmailDraft = ''
        state.confTokenDraft = ''
        state.confNotice = { text: getStrings(currentLocale()).confClearedNotice, tone: 'warning' }
      } catch (e) {
        state.confNotice = { text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (action === 'dismiss-alert') {
    state.dismissedAlertKey = target.dataset.alertKey ?? null
    render()
    return
  }

  if (action === 'toggle-ws') {
    const wsId = target.dataset.wsId
    if (!wsId) return
    const ws = findWorkspace(wsId)
    const def = ws ? ws.isActive || ws.sessions.length > 0 || ws.unread : true
    const cur = wsId in state.expandedWorkspaces ? state.expandedWorkspaces[wsId] : def
    state.expandedWorkspaces[wsId] = !cur
    render()
    return
  }

  if (action === 'toggle-ws-manage') {
    const wsId = target.dataset.wsId
    if (!wsId) return
    if (state.managingWorkspaceId === wsId) {
      state.managingWorkspaceId = null
    } else {
      state.managingWorkspaceId = wsId
      const ws = findWorkspace(wsId)
      if (ws) state.wsDrafts[wsId] = { comment: ws.comment, name: ws.name, ref: '' }
    }
    render()
    return
  }

  if (action === 'open-ws') {
    const ws = target.dataset.wsId ? findWorkspace(target.dataset.wsId) : undefined
    if (!ws) return
    void (async () => {
      state.wsNotice = null
      try {
        const res = await getOrca().plugin.request<ActionResult>('workspace.open', {
          workspaceId: ws.id,
          workspacePath: ws.path
        })
        if (!res.ok && res.detail) {
          state.wsNotice = { workspaceId: ws.id, text: res.detail, tone: 'warning' }
        }
      } catch (e) {
        state.wsNotice = { workspaceId: ws.id, text: (e as Error).message, tone: 'danger' }
      }
      render()
    })()
    return
  }

  if (action === 'toggle-ws-unread') {
    const ws = target.dataset.wsId ? findWorkspace(target.dataset.wsId) : undefined
    if (!ws) return
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('workspace.setUnread', {
          selector: ws.selector,
          unread: !ws.unread
        })
      } catch (e) {
        state.wsNotice = { workspaceId: ws.id, text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (action === 'remove-ws-ref') {
    const ws = target.dataset.wsId ? findWorkspace(target.dataset.wsId) : undefined
    const ref = target.dataset.ref
    if (!ws || !ref) return
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>(
          'workspace.removeReference',
          { selector: ws.selector, urlOrKey: ref }
        )
      } catch (e) {
        state.wsNotice = { workspaceId: ws.id, text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (action === 'launch-agent') {
    const ws = target.dataset.wsId ? findWorkspace(target.dataset.wsId) : undefined
    const agent = target.dataset.agent
    if (!ws || !agent) return
    void withBusy(async () => {
      try {
        const res = await getOrca().plugin.request<ActionResult>('workspace.launchAgent', {
          selector: ws.selector,
          agent
        })
        const t = getStrings(currentLocale())
        state.wsNotice = {
          workspaceId: ws.id,
          text: res.detail ?? (res.ok ? t.agentLaunched(agent) : t.launchFailed),
          tone: res.ok ? 'success' : 'warning'
        }
      } catch (e) {
        state.wsNotice = { workspaceId: ws.id, text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (action === 'focus-session') {
    const session = target.dataset.sessionId ? findSession(target.dataset.sessionId) : undefined
    if (!session) return
    void (async () => {
      state.cardNotice = null
      try {
        const res = await getOrca().plugin.request<ActionResult>('session.focus', {
          workspaceId: session.workspaceId,
          workspacePath: session.workspacePath,
          terminalId: session.terminalId,
          kind: session.kind
        })
        const t = getStrings(currentLocale())
        state.cardNotice = {
          sessionId: session.id,
          text: res.detail ?? (res.ok ? t.sessionFocused : t.sessionFocusFailed),
          tone: res.ok ? 'accent' : 'warning'
        }
      } catch (e) {
        state.cardNotice = {
          sessionId: session.id,
          text: (e as Error).message,
          tone: 'danger'
        }
      }
      render()
    })()
    return
  }

  if (action === 'open-replay') {
    const session = target.dataset.sessionId ? findSession(target.dataset.sessionId) : undefined
    if (!session) return
    state.tab = 'replay'
    savePrefs()
    void loadReplay(session)
    return
  }

  if (action === 'toggle-session-link') {
    const sid = target.dataset.sessionId
    if (!sid) return
    state.editingSessionId = state.editingSessionId === sid ? null : sid
    render()
    return
  }

  if (action === 'unpin-issue') {
    const sessionId = target.dataset.sessionId
    const issueId = target.dataset.issueId
    if (!sessionId || !issueId) return
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('session.unpinIssue', {
          sessionId,
          issueId
        })
      } catch (e) {
        state.cardNotice = { sessionId, text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (action === 'refresh-inbox') {
    void loadInbox()
    return
  }

  if (action === 'toggle-msg') {
    const id = target.dataset.msgId
    if (!id) return
    state.expandedMessageIds[id] = !state.expandedMessageIds[id]
    state.readMessageIds[id] = true
    render()
    return
  }

  if (action === 'mark-all-read') {
    for (const m of state.inbox?.messages ?? []) {
      state.readMessageIds[m.id] = true
    }
    render()
    return
  }

  if (action === 'toggle-issue-group') {
    const key = target.dataset.groupKey
    if (!key) return
    state.collapsedIssueGroups[key] = !state.collapsedIssueGroups[key]
    render()
    return
  }

  if (action === 'refresh-replay') {
    const s =
      state.snapshot?.sessions.find((row) => row.id === state.replaySessionId) ??
      state.snapshot?.sessions[0]
    if (s) void loadReplay(s)
    return
  }

  if (action === 'refresh-commits') {
    const ws =
      state.snapshot?.workspaces.find((w) => w.path === state.commitsWorkspacePath) ??
      state.snapshot?.workspaces[0]
    if (ws) void loadCommits(ws)
    return
  }

  if (action === 'toggle-commit') {
    const hash = target.dataset.hash
    if (hash) void loadCommitDetail(hash)
    return
  }

  if (action === 'refresh-resources') {
    void loadResources()
    return
  }

  if (action === 'toggle-res-wt') {
    const wtId = target.dataset.wtId
    if (!wtId) return
    state.collapsedResWorktrees[wtId] = !state.collapsedResWorktrees[wtId]
    render()
  }
})

// Input typing handlers
root.addEventListener('input', (event) => {
  const el = event.target as HTMLInputElement
  const inputType = el.dataset.input
  if (inputType === 'global-query') {
    state.query = el.value
    render('global-query')
    return
  }
  if (inputType === 'inbox-query') {
    state.inboxQuery = el.value
    render('inbox-query')
    return
  }
  if (el.dataset.draft === 'pin' && el.dataset.sessionId) {
    state.pinDrafts[el.dataset.sessionId] = el.value
    return
  }
  if (el.dataset.wsDraft && el.dataset.wsId) {
    const wsId = el.dataset.wsId
    const ws = findWorkspace(wsId)
    const cur = state.wsDrafts[wsId] ?? { comment: ws?.comment ?? '', name: ws?.name ?? '', ref: '' }
    const field = el.dataset.wsDraft as 'comment' | 'name' | 'ref'
    state.wsDrafts[wsId] = { ...cur, [field]: el.value }
    return
  }
  if (el.dataset.confDraft) {
    const f = el.dataset.confDraft
    if (f === 'baseUrl') state.confBaseUrlDraft = el.value
    else if (f === 'email') state.confEmailDraft = el.value
    else if (f === 'token') state.confTokenDraft = el.value
  }
})

// Select & Checkbox change handlers
root.addEventListener('change', (event) => {
  const el = event.target as HTMLInputElement | HTMLSelectElement
  const changeType = el.dataset.change
  if (!changeType) return

  if (changeType === 'state-filter') {
    state.stateFilter = el.value
    savePrefs()
    render()
    return
  }
  if (changeType === 'repo-filter') {
    state.repoFilter = el.value
    savePrefs()
    render()
    return
  }
  if (changeType === 'hide-empty-ws') {
    state.hideEmptyWorkspaces = (el as HTMLInputElement).checked
    savePrefs()
    render()
    return
  }
  if (changeType === 'replay-tools') {
    state.replayShowTools = (el as HTMLInputElement).checked
    savePrefs()
    render()
    return
  }
  if (changeType === 'replay-session') {
    const s = findSession(el.value)
    if (s) void loadReplay(s)
    return
  }
  if (changeType === 'commits-ws') {
    const ws = state.snapshot?.workspaces.find((w) => w.path === el.value)
    if (ws) void loadCommits(ws)
    return
  }
  if (changeType === 'ws-status' && el.dataset.wsId) {
    const ws = findWorkspace(el.dataset.wsId)
    if (!ws) return
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('workspace.setStatus', {
          selector: ws.selector,
          status: el.value
        })
      } catch (e) {
        state.wsNotice = { workspaceId: ws.id, text: (e as Error).message, tone: 'danger' }
      }
    })
  }
})

// Form submit handlers
root.addEventListener('submit', (event) => {
  const form = event.target as HTMLFormElement
  const formType = form.dataset.form
  if (!formType) return
  event.preventDefault()

  if (formType === 'confluence-auth') {
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('confluence.saveAuth', {
          baseUrl: state.confBaseUrlDraft,
          email: state.confEmailDraft,
          apiToken: state.confTokenDraft
        })
        state.confTokenDraft = ''
        state.confNotice = { text: getStrings(currentLocale()).confSavedNotice, tone: 'success' }
      } catch (e) {
        state.confNotice = { text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (formType === 'pin-issue' && form.dataset.sessionId) {
    const sessionId = form.dataset.sessionId
    const rawKey = (state.pinDrafts[sessionId] ?? '').trim()
    if (!rawKey) return
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('session.pinIssue', {
          sessionId,
          rawKey
        })
        state.pinDrafts[sessionId] = ''
        state.editingSessionId = null
      } catch (e) {
        state.cardNotice = { sessionId, text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  const wsId = form.dataset.wsId
  const ws = wsId ? findWorkspace(wsId) : undefined
  if (!ws || !wsId) return
  const draft = state.wsDrafts[wsId] ?? { comment: ws.comment, name: ws.name, ref: '' }

  if (formType === 'ws-comment') {
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('workspace.setComment', {
          selector: ws.selector,
          comment: draft.comment
        })
        state.wsNotice = { workspaceId: wsId, text: getStrings(currentLocale()).noteSaved, tone: 'success' }
      } catch (e) {
        state.wsNotice = { workspaceId: wsId, text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (formType === 'ws-rename') {
    const name = draft.name.trim()
    if (!name) return
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('workspace.rename', {
          workspaceId: ws.id,
          selector: ws.selector,
          name
        })
        state.wsNotice = { workspaceId: wsId, text: getStrings(currentLocale()).wsRenamed, tone: 'success' }
      } catch (e) {
        state.wsNotice = { workspaceId: wsId, text: (e as Error).message, tone: 'danger' }
      }
    })
    return
  }

  if (formType === 'ws-ref') {
    const ref = draft.ref.trim()
    if (!ref) return
    void withBusy(async () => {
      try {
        state.snapshot = await getOrca().plugin.request<DashboardSnapshot>('workspace.addReference', {
          selector: ws.selector,
          ref
        })
        state.wsDrafts[wsId] = { ...draft, ref: '' }
        state.wsNotice = { workspaceId: wsId, text: getStrings(currentLocale()).refAdded(ref), tone: 'success' }
      } catch (e) {
        state.wsNotice = { workspaceId: wsId, text: (e as Error).message, tone: 'danger' }
      }
    })
  }
})

// Boot
async function boot(): Promise<void> {
  render()
  const api = window.orca
  if (!api) return

  try {
    const saved = (await api.storage.get(PREFS_KEY)) as Partial<{
      tab: TabKey
      locale: Locale
      stateFilter: string
      repoFilter: string
      hideEmptyWorkspaces: boolean
      replayShowTools: boolean
    }> | null
    if (saved) {
      if (saved.tab) state.tab = saved.tab
      if (saved.locale === 'en' || saved.locale === 'ko') {
        state.locale = saved.locale
        document.documentElement.lang = saved.locale
      }
      if (saved.stateFilter) state.stateFilter = saved.stateFilter
      if (saved.repoFilter) state.repoFilter = saved.repoFilter
      if (typeof saved.hideEmptyWorkspaces === 'boolean') {
        state.hideEmptyWorkspaces = saved.hideEmptyWorkspaces
      }
      if (typeof saved.replayShowTools === 'boolean') {
        state.replayShowTools = saved.replayShowTools
      }
    }
  } catch {
    // Ignore storage read errors.
  }

  api.plugin.on('dashboard.changed', (next) => {
    state.snapshot = next as DashboardSnapshot
    syncLocaleFromSnapshot(state.snapshot)
    render()
  })
  api.on('agent.status.changed', () => void loadDashboard(false))
  api.on('workspace.changed', () => void loadDashboard(false))

  await loadDashboard(false)
  if (state.tab === 'messages') void loadInbox()
  if (state.tab === 'resources') void loadResources()
  if (state.tab === 'commits' && state.snapshot?.workspaces[0]) {
    void loadCommits(state.snapshot.workspaces[0])
  }
  if (state.tab === 'replay' && state.snapshot?.sessions[0]) {
    void loadReplay(state.snapshot.sessions[0])
  }
}

void boot()
