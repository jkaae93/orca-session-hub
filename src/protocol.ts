// The panel <-> worker contract, declared once: panel and worker both read it.
export {}

export type IssueKind = 'jira' | 'github-issue' | 'github-pr' | 'confluence' | 'doc'

export type MatchSource = 'manual' | 'session' | 'linked' | 'branch' | 'workspace'

export type IssueStatusCategory = 'todo' | 'in-progress' | 'done' | 'unknown'

export type Locale = 'en' | 'ko'

export type LanguageSetting = 'auto' | 'en' | 'ko'

export type SessionState = 'working' | 'blocked' | 'waiting' | 'done' | 'unknown'

export type WorkspaceStatus = 'todo' | 'in-progress' | 'in-review' | 'completed' | string

export interface QuickAgentOption {
  id: string
  name: string
}

export interface IssueRef {
  /** Canonical identifier, e.g. jira:ENG-142, gh:acme/app#42, conf:464617562, doc:RFC-12. */
  id: string
  kind: IssueKind
  /** Human-facing key, e.g. ENG-142, acme/app#42, CONF-464617562, RFC-12. */
  key: string
  repo: string | null
  title: string | null
  status: string | null
  statusCategory: IssueStatusCategory
  assignee: string | null
  url: string | null
  source: MatchSource
}

export interface SessionRecord {
  id: string
  orcaSessionId: string | null
  terminalId: string | null
  paneKey: string | null
  kind: 'chat' | 'terminal'
  agent: string
  title: string
  state: SessionState
  updatedAt: number
  workspaceId: string | null
  workspaceName: string
  repoName: string
  workspacePath: string | null
  branch: string | null
  lastMessage: string | null
  issues: IssueRef[]
}

export interface WorkspaceRecord {
  id: string
  /** Exact CLI selector for `orca worktree set` / `orca reference` / `orca agent launch`. */
  selector: string
  kind: 'worktree' | 'folder'
  repoName: string
  name: string
  path: string
  branch: string | null
  workspaceStatus: WorkspaceStatus
  comment: string
  isActive: boolean
  isPinned: boolean
  unread: boolean
  liveTerminalCount: number
  lastActivityAt: number | null
  linkedIssues: IssueRef[]
  sessions: SessionRecord[]
}

export interface IssueGroup {
  issue: IssueRef
  sessions: SessionRecord[]
}

export interface DashboardSnapshot {
  generatedAt: number
  locale?: Locale
  workspaces: WorkspaceRecord[]
  sessions: SessionRecord[]
  issueGroups: IssueGroup[]
  unassignedCount: number
  quickLaunchAgents: QuickAgentOption[]
  confluenceConfigured: boolean
  confluenceBaseUrl: string
  warnings: string[]
}

export interface ActionResult {
  ok: boolean
  mode?: 'terminal' | 'workspace'
  detail?: string
}

export interface ReplayEntry {
  kind: 'message' | 'tool' | 'terminal'
  role: string | null
  text: string
  toolName?: string | null
  toolState?: string | null
}

export interface ReplaySnapshot {
  sessionId: string
  title: string
  kind: string
  agent: string
  entries: ReplayEntry[]
  truncated: boolean
  warning?: string
}

export interface InboxMessage {
  id: string
  runId: string
  fromHandle: string
  fromLabel: string
  toHandle: string
  toLabel: string
  subject: string
  body: string
  type: string
  threadId: string | null
  read: boolean
  createdAt: string
}

export interface OrchestrationWorkerRow {
  dispatchId: string
  taskId: string | null
  agent: string
  state: string
  liveness: string
  workspace: string | null
}

export interface InboxSnapshot {
  generatedAt: number
  messages: InboxMessage[]
  workers: OrchestrationWorkerRow[]
  warnings: string[]
}

export interface CommitRow {
  hash: string
  shortHash: string
  parents: string[]
  refs: string[]
  author: string
  date: string
  subject: string
  issues: string[]
}

export interface CommitsSnapshot {
  workspacePath: string
  workspaceLabel: string
  branch: string | null
  commits: CommitRow[]
  warning?: string
}

export interface CommitFileChange {
  status: string
  path: string
  added: number | null
  deleted: number | null
}

export interface CommitDetail {
  hash: string
  body: string
  stat: string
  files: CommitFileChange[]
}

export interface ResourceSessionRow {
  paneKey: string | null
  pid: number
  cpu: number
  memoryMb: number
  title: string
  agent: string
  state: string
}

export interface ResourceWorktreeRow {
  worktreeId: string
  repoName: string
  worktreeName: string
  cpu: number
  memoryMb: number
  sessions: ResourceSessionRow[]
}

export interface ResourceAlert {
  level: 'warning' | 'danger'
  target: string
  message: string
}

export interface ResourceSnapshot {
  generatedAt: number
  appCpu: number
  appMemoryMb: number
  appBreakdown: {
    mainMb: number
    rendererMb: number
    otherMb: number
  }
  totalSessionsCpu: number
  totalSessionsMemoryMb: number
  cpuAlertThresholdPct: number
  sessionMemoryAlertMb: number
  worktrees: ResourceWorktreeRow[]
  alerts: ResourceAlert[]
  warning?: string
}

declare module 'orca' {
  interface PluginRequests {
    /** Collects workspaces and sessions across Orca and enriches matched Jira/GitHub/Confluence/Doc items. */
    'dashboard.load': { input: { refresh?: boolean }; output: DashboardSnapshot }
    /** Focuses a session's terminal pane or opens its workspace. */
    'session.focus': {
      input: {
        workspaceId?: string | null
        workspacePath?: string | null
        terminalId?: string | null
        kind?: 'chat' | 'terminal'
      }
      output: ActionResult
    }
    /** Pins a Jira ticket, GitHub issue/PR, Confluence page, or doc URL/ID to a specific session. */
    'session.pinIssue': {
      input: { sessionId: string; rawKey: string }
      output: DashboardSnapshot
    }
    /** Removes a manually pinned item from a session. */
    'session.unpinIssue': {
      input: { sessionId: string; issueId: string }
      output: DashboardSnapshot
    }
    /** Opens (activates) a workspace in Orca. */
    'workspace.open': {
      input: { workspaceId?: string | null; workspacePath?: string | null }
      output: ActionResult
    }
    /** Updates a workspace card's status (todo, in-progress, in-review, completed). */
    'workspace.setStatus': {
      input: { selector: string; status: string }
      output: DashboardSnapshot
    }
    /** Updates a workspace card's short status comment. */
    'workspace.setComment': {
      input: { selector: string; comment: string }
      output: DashboardSnapshot
    }
    /** Marks a workspace read or unread. */
    'workspace.setUnread': {
      input: { selector: string; unread: boolean }
      output: DashboardSnapshot
    }
    /** Renames a workspace card in Orca's sidebar. */
    'workspace.rename': {
      input: { workspaceId: string; selector: string; name: string }
      output: DashboardSnapshot
    }
    /** Attaches a Jira key or issue/PR/doc URL to a workspace's references. */
    'workspace.addReference': {
      input: { selector: string; ref: string }
      output: DashboardSnapshot
    }
    /** Removes a reference URL from a workspace. */
    'workspace.removeReference': {
      input: { selector: string; urlOrKey: string }
      output: DashboardSnapshot
    }
    /** Launches a new agent session inside a workspace. */
    'workspace.launchAgent': {
      input: { selector: string; agent: string }
      output: ActionResult
    }
    /** Stores optional Confluence base URL & encrypted API credentials in Orca secrets. */
    'confluence.saveAuth': {
      input: { baseUrl?: string; email?: string; apiToken?: string }
      output: DashboardSnapshot
    }
    /** Clears stored Confluence API credentials from Orca secrets. */
    'confluence.clearAuth': {
      input: Record<string, never>
      output: DashboardSnapshot
    }
    /** Updates the plugin's display language setting (auto, en, or ko). */
    'settings.setLanguage': {
      input: { language: LanguageSetting }
      output: DashboardSnapshot
    }
    /** Loads transcript entries for a session (chat or terminal). */
    'replay.load': {
      input: {
        orcaSessionId?: string | null
        terminalId?: string | null
        title?: string
        limit?: number
      }
      output: ReplaySnapshot
    }
    /** Loads Orca orchestration inbox messages and supervised workers. */
    'inbox.load': { input: { limit?: number }; output: InboxSnapshot }
    /** Loads recent git commits for a workspace. */
    'commits.load': {
      input: { workspacePath: string; workspaceLabel?: string; limit?: number }
      output: CommitsSnapshot
    }
    /** Loads full message and diffstat for a single commit. */
    'commits.detail': {
      input: { workspacePath: string; hash: string }
      output: CommitDetail
    }
    /** Loads CPU and memory telemetry from Orca diagnostics. */
    'resources.load': { input: Record<string, never>; output: ResourceSnapshot }
  }
  interface PluginPanelEvents {
    /** Posted when a refresh finishes, so every open panel stays in step. */
    'dashboard.changed': DashboardSnapshot
  }
}
