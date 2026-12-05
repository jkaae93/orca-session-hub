// Bilingual (English / Korean) i18n helpers shared by the panel UI and plugin worker.

export type Locale = 'en' | 'ko'
export type LanguageSetting = 'auto' | 'en' | 'ko'

export function detectSystemLocale(): string {
  if (typeof navigator !== 'undefined' && typeof navigator.language === 'string') {
    return navigator.language
  }
  if (typeof process !== 'undefined' && process.env) {
    const envLang = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG
    if (envLang) return envLang
  }
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en'
  } catch {
    return 'en'
  }
}

export function resolveLocale(
  setting?: string | null,
  systemLocale?: string | null
): Locale {
  if (setting === 'en') return 'en'
  if (setting === 'ko') return 'ko'
  const raw = (systemLocale ?? detectSystemLocale()).toLowerCase()
  return raw.startsWith('ko') ? 'ko' : 'en'
}

export function formatRelativeTimeLocalized(
  ms: number | null | undefined,
  locale: Locale,
  now = Date.now()
): string {
  if (!ms || !Number.isFinite(ms)) return '-'
  const diffSec = Math.max(0, Math.floor((now - ms) / 1000))
  if (locale === 'ko') {
    if (diffSec < 45) return '방금 전'
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}분 전`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`
    return `${Math.floor(diffSec / 86400)}일 전`
  }
  if (diffSec < 45) return 'Just now'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
  return `${Math.floor(diffSec / 86400)}d ago`
}

export interface UiStrings {
  // Header & Language toggle
  langToggleCode: string
  langToggleTitle: string
  confluenceConnectedTitle: string
  confluenceSetupTitle: string
  confluenceSetupAria: string
  refresh: string
  dismissAlert: string

  // Confluence drawer
  confDrawerTitle: string
  confConnected: string
  confNotConnected: string
  confBaseUrlPlaceholder: string
  confBaseUrlAria: string
  confEmailPlaceholder: string
  confEmailAria: string
  confTokenPlaceholder: string
  confTokenAria: string
  save: string
  clearCredentials: string
  confSavedNotice: string
  confClearedNotice: string

  // Summary pills & Alerts
  pillWorkspaces: (n: number) => string
  pillActive: (n: number) => string
  pillIssuesDocs: (n: number) => string
  pillUnread: (n: number) => string
  pillUnlinked: (n: number) => string
  sessionBlockedAlert: (repo: string, title: string) => string

  // Global search & filters
  searchGlobalPlaceholder: string
  searchAria: string
  stateFilterAria: string
  stateFilterAll: string
  stateFilterActive: string
  stateFilterLinked: string
  stateFilterUnlinked: string
  repoFilterAria: string
  repoFilterAll: string
  onlyWorkspacesWithSessions: string

  // Tabs
  tabsAria: string
  tabWorkspaces: (n: number) => string
  tabIssues: (n: number) => string
  tabMessages: string
  tabReplay: string
  tabCommits: string
  tabResources: string

  // Status & Badge labels
  wsStatus: Record<'todo' | 'in-progress' | 'in-review' | 'completed', string>
  sessionState: Record<'working' | 'blocked' | 'waiting' | 'done' | 'unknown', string>
  kindChat: string
  kindTerminal: string
  issueKind: Record<'jira' | 'github-issue' | 'github-pr' | 'confluence' | 'doc', string>
  matchSource: Record<'manual' | 'session' | 'linked' | 'branch' | 'workspace', string>

  // Issue chip & Session card
  unlink: string
  unlinkAria: (key: string) => string
  assigneeLabel: (name: string) => string
  focusTerminal: string
  openWorkspace: string
  replayTitle: string
  linkIssueTitle: string
  noLinkedIssues: string
  pinInputPlaceholder: string
  pinInputAria: string
  pinAction: string
  latestMessage: (msg: string) => string

  // Workspace card
  wsCurrent: string
  wsUnread: string
  wsPinned: string
  wsSessionsMeta: (total: number, active: number) => string
  wsTerminalsMeta: (count: number) => string
  open: string
  markRead: string
  markUnread: string
  manage: string
  notePrefix: (comment: string) => string
  wsStatusLabel: string
  notePlaceholder: string
  noteAria: string
  saveNote: string
  wsNamePlaceholder: string
  wsNameAria: string
  renameWs: string
  refPlaceholder: string
  refAria: string
  addRef: string
  noSessionsInWs: string
  emptyWorkspacesTitle: string
  emptyWorkspacesDesc: string

  // Issues & Docs tab
  emptyIssuesTitle: string
  emptyIssuesDesc: string
  issueGroupActive: string
  issueGroupActiveMeta: string
  issueGroupOther: string
  issueGroupOtherMeta: string
  issueSessionsCount: (n: number) => string

  // Messages tab
  inboxNotLoaded: string
  load: string
  messagesCount: (n: number) => string
  workersCount: (n: number) => string
  inboxSearchPlaceholder: string
  inboxSearchAria: string
  colAgent: string
  colState: string
  colLiveness: string
  colDispatch: string
  emptyMessagesTitle: string
  emptyMessagesDesc: string
  notifCenterHeader: (n: number) => string
  markAllRead: string
  unreadLabel: string
  noBody: string
  bundledAlerts: (n: number) => string
  collapse: string
  expandDetails: string

  // Replay tab
  emptyReplaySessions: string
  selectSessionAria: string
  showToolCalls: string
  loadTranscript: string
  replayTruncatedNote: string
  emptyReplayEntries: string
  toolLabel: string
  terminalScreen: string
  roleUser: string
  roleAssistant: string

  // Commits tab
  emptyCommitWorkspaces: string
  selectWorkspaceAria: string
  refreshGraph: string
  commitsCount: (n: number) => string
  loadRecentCommits: string
  emptyCommits: string

  // Resources tab
  resourcesNotLoaded: string
  measure: string
  resAppPill: (cpu: number, memMb: number) => string
  resSessionsPill: (cpu: number, memMb: number) => string
  appMemoryBreakdownTitle: string
  totalLabel: string
  emptyResourceWorktrees: string
  resWorktreeMeta: (cpu: number, memMb: number, procs: number) => string
  colSession: string
  colMemory: string

  // Client & Worker messages
  noFrameApi: string
  noteSaved: string
  wsRenamed: string
  refAdded: (ref: string) => string
  agentLaunched: (agent: string) => string
  launchFailed: string
  sessionFocused: string
  sessionFocusFailed: string
  statusBarText: (active: number, total: number, issues: number) => string
  statusBarTooltip: (active: number, total: number, issues: number) => string
  focusAlreadyInWsChat: string
  focusMovedToWsChat: string
  focusMovedToWsTerminalClosed: string
  focusMovedToWsChatShort: string
  focusMovedToWsShort: string
  focusNoTarget: string
  invalidPinInput: string
  noWorkspaceToOpen: string
  emptyRefInput: string
  confStatusDraft: string
  confStatusArchived: string
  confStatusSpaceDoc: (space: string) => string
  confStatusPublished: string
  workspaceLoadFailed: (msg: string) => string
  agentSessionFallback: (agent: string) => string
  notionDocTitle: string
  replaySessionFallback: string
  replayLoadFailed: (msg: string) => string
  replayTerminalOnlyWarning: string
  replayTerminalReadFailed: (msg: string) => string
  replayUnsupportedWarning: string
  inboxLoadFailed: (msg: string) => string
  inboxNoSubject: string
  gitCommitsFailed: (msg: string) => string
  resParseFailed: string
  resAppTarget: string
  resAppMemAlert: (usedMb: number, thresholdMb: number) => string
  resCpuAlert: (cpu: number, pid: number | string) => string
  resMemAlert: (memMb: number, pid: number | string) => string
  resLoadFailed: (msg: string) => string
}

const EN: UiStrings = {
  langToggleCode: 'EN',
  langToggleTitle: 'Switch to Korean (한국어)',
  confluenceConnectedTitle: 'Confluence connected (Settings)',
  confluenceSetupTitle: 'Configure Confluence integration',
  confluenceSetupAria: 'Confluence integration settings',
  refresh: 'Refresh',
  dismissAlert: 'Dismiss alert',

  confDrawerTitle: 'Confluence Integration (Optional · Encrypted)',
  confConnected: 'Connected',
  confNotConnected: 'Not connected',
  confBaseUrlPlaceholder: 'Base URL (e.g. https://example.atlassian.net/wiki)',
  confBaseUrlAria: 'Confluence Base URL',
  confEmailPlaceholder: 'Account email (Cloud Basic Auth · leave blank for PAT)',
  confEmailAria: 'Confluence email',
  confTokenPlaceholder: 'API token or PAT (stored encrypted in OS keychain)',
  confTokenAria: 'Confluence API token',
  save: 'Save',
  clearCredentials: 'Clear credentials',
  confSavedNotice: 'Confluence settings saved.',
  confClearedNotice: 'Confluence credentials cleared.',

  pillWorkspaces: (n) => `Workspaces ${n}`,
  pillActive: (n) => `Active ${n}`,
  pillIssuesDocs: (n) => `Issues·Docs ${n}`,
  pillUnread: (n) => `Unread ${n}`,
  pillUnlinked: (n) => `Unlinked ${n}`,
  sessionBlockedAlert: (repo, title) => `${repo} / ${title} is blocked.`,

  searchGlobalPlaceholder: 'Search workspaces, sessions, Jira, docs, notes',
  searchAria: 'Search',
  stateFilterAria: 'State filter',
  stateFilterAll: 'All states',
  stateFilterActive: 'Active (working/waiting/blocked)',
  stateFilterLinked: 'Linked',
  stateFilterUnlinked: 'Unlinked',
  repoFilterAria: 'Repository filter',
  repoFilterAll: 'All repos',
  onlyWorkspacesWithSessions: 'Only workspaces with sessions',

  tabsAria: 'Dashboard tabs',
  tabWorkspaces: (n) => `Workspaces (${n})`,
  tabIssues: (n) => `Issues & Docs (${n})`,
  tabMessages: 'Messages',
  tabReplay: 'Replay',
  tabCommits: 'Commits',
  tabResources: 'Resources',

  wsStatus: {
    todo: 'To Do',
    'in-progress': 'In Progress',
    'in-review': 'In Review',
    completed: 'Done'
  },
  sessionState: {
    working: 'Working',
    blocked: 'Blocked',
    waiting: 'Waiting',
    done: 'Done',
    unknown: 'Unknown'
  },
  kindChat: 'Chat',
  kindTerminal: 'Terminal',
  issueKind: {
    jira: 'Jira',
    'github-issue': 'GitHub Issue',
    'github-pr': 'GitHub PR',
    confluence: 'Confluence',
    doc: 'Document'
  },
  matchSource: {
    manual: 'Manual pin',
    session: 'Detected in session',
    linked: 'Workspace link',
    branch: 'Branch',
    workspace: 'Workspace inferred'
  },

  unlink: 'Unlink',
  unlinkAria: (key) => `Unlink ${key}`,
  assigneeLabel: (name) => `Assignee: ${name}`,
  focusTerminal: 'Focus terminal',
  openWorkspace: 'Open workspace',
  replayTitle: 'Replay',
  linkIssueTitle: 'Link issue / doc',
  noLinkedIssues: 'No linked issues',
  pinInputPlaceholder: 'ENG-142, owner/repo#12, Confluence/Doc URL',
  pinInputAria: 'Issue or document key/URL',
  pinAction: 'Pin',
  latestMessage: (msg) => `Latest: ${msg}`,

  wsCurrent: 'Current',
  wsUnread: 'Unread',
  wsPinned: 'Pinned',
  wsSessionsMeta: (total, active) => `Sessions ${total} (Active ${active})`,
  wsTerminalsMeta: (count) => `Terminals ${count}`,
  open: 'Open',
  markRead: 'Mark as read',
  markUnread: 'Mark as unread',
  manage: 'Manage',
  notePrefix: (comment) => `Note: ${comment}`,
  wsStatusLabel: 'Workspace status',
  notePlaceholder: 'Add note (leave empty to clear)',
  noteAria: 'Workspace note',
  saveNote: 'Save note',
  wsNamePlaceholder: 'Workspace name',
  wsNameAria: 'Workspace name',
  renameWs: 'Rename',
  refPlaceholder: 'Jira key or issue/doc URL',
  refAria: 'Reference URL or key',
  addRef: 'Add reference',
  noSessionsInWs: 'No sessions in this workspace.',
  emptyWorkspacesTitle: 'No workspaces to display',
  emptyWorkspacesDesc: 'Try changing the filters or refreshing.',

  emptyIssuesTitle: 'No linked issues or documents',
  emptyIssuesDesc: 'Link tickets or docs from a workspace or session card.',
  issueGroupActive: 'Active Issues · Docs',
  issueGroupActiveMeta: 'Linked sessions',
  issueGroupOther: 'Other / Done',
  issueGroupOtherMeta: 'Linked items',
  issueSessionsCount: (n) => `· ${n} ${n === 1 ? 'session' : 'sessions'}`,

  inboxNotLoaded: 'Inbox not loaded yet',
  load: 'Load',
  messagesCount: (n) => `Messages ${n}`,
  workersCount: (n) => `Workers ${n}`,
  inboxSearchPlaceholder: 'Search sender, receiver, subject, body',
  inboxSearchAria: 'Search messages',
  colAgent: 'Agent',
  colState: 'State',
  colLiveness: 'Liveness',
  colDispatch: 'Dispatch',
  emptyMessagesTitle: 'No orchestration messages',
  emptyMessagesDesc: 'Messages from orca orchestration send / reply appear here.',
  notifCenterHeader: (n) => `Notification Center · Latest ${n}`,
  markAllRead: 'Mark all read',
  unreadLabel: 'Unread',
  noBody: '(No body)',
  bundledAlerts: (n) => ` · ${n} bundled alerts`,
  collapse: 'Collapse',
  expandDetails: 'Show details',

  emptyReplaySessions: 'No sessions available to replay',
  selectSessionAria: 'Select session',
  showToolCalls: 'Show tool calls',
  loadTranscript: 'Load transcript',
  replayTruncatedNote: 'Showing the latest 60 entries.',
  emptyReplayEntries: 'No transcript entries to display',
  toolLabel: 'Tool',
  terminalScreen: 'Terminal screen',
  roleUser: 'User',
  roleAssistant: 'Assistant',

  emptyCommitWorkspaces: 'No workspaces available for Git log',
  selectWorkspaceAria: 'Select workspace',
  refreshGraph: 'Refresh graph',
  commitsCount: (n) => `Commits ${n}`,
  loadRecentCommits: 'Load recent commits',
  emptyCommits: 'No commits to display',

  resourcesNotLoaded: 'Resource diagnostics not loaded yet',
  measure: 'Measure',
  resAppPill: (cpu, memMb) => `App ${cpu}% / ${memMb} MB`,
  resSessionsPill: (cpu, memMb) => `Sessions ${cpu}% / ${memMb} MB`,
  appMemoryBreakdownTitle: 'Orca App Memory Breakdown',
  totalLabel: 'Total',
  emptyResourceWorktrees: 'No active workspace session processes',
  resWorktreeMeta: (cpu, memMb, procs) => `${cpu}% · ${memMb} MB · ${procs} proc`,
  colSession: 'Session',
  colMemory: 'Memory',

  noFrameApi: 'Orca frame API is not available.',
  noteSaved: 'Note saved.',
  wsRenamed: 'Workspace renamed.',
  refAdded: (ref) => `Added reference ${ref}.`,
  agentLaunched: (agent) => `Started ${agent} session.`,
  launchFailed: 'Failed to launch agent.',
  sessionFocused: 'Focused session.',
  sessionFocusFailed: 'Could not focus session.',
  statusBarText: (active, total, issues) => `Sessions ${active}/${total} · Items ${issues}`,
  statusBarTooltip: (active, total, issues) =>
    `${active} active / ${total} total sessions, ${issues} tracked issues & docs`,
  focusAlreadyInWsChat:
    'Already in this workspace. Focusing an individual chat tab is not yet supported by the Orca API—select it from the top tabs.',
  focusMovedToWsChat: 'Switched to workspace. Select the chat tab from the top tabs.',
  focusMovedToWsTerminalClosed:
    'Terminal pane is closed or detached; switched to the workspace instead.',
  focusMovedToWsChatShort: 'Switched to workspace. Select the chat tab above.',
  focusMovedToWsShort: 'Switched to workspace.',
  focusNoTarget: 'No terminal or workspace target found.',
  invalidPinInput:
    'Enter a valid Jira key (e.g. ENG-142), GitHub issue/PR (owner/repo#12), Confluence page (CONF-123456), or document URL.',
  noWorkspaceToOpen: 'No workspace information available to open.',
  emptyRefInput: 'Enter a Jira key (e.g. ENG-142) or an issue/PR/document URL.',
  confStatusDraft: 'Draft',
  confStatusArchived: 'Archived',
  confStatusSpaceDoc: (space) => `${space} Doc`,
  confStatusPublished: 'Published',
  workspaceLoadFailed: (msg) => `Failed to load workspaces: ${msg}`,
  agentSessionFallback: (agent) => `${agent} session`,
  notionDocTitle: 'Notion Document',
  replaySessionFallback: 'Session',
  replayLoadFailed: (msg) => `Failed to load transcript: ${msg}`,
  replayTerminalOnlyWarning:
    'No Orca session ID found; showing the current terminal screen output only.',
  replayTerminalReadFailed: (msg) => `Failed to read terminal output: ${msg}`,
  replayUnsupportedWarning: 'No session ID or terminal handle available for replay.',
  inboxLoadFailed: (msg) => `Failed to load inbox: ${msg}`,
  inboxNoSubject: '(No subject)',
  gitCommitsFailed: (msg) => `Failed to read Git commit history: ${msg}`,
  resParseFailed: 'Failed to parse Orca memory diagnostics response.',
  resAppTarget: 'Orca App',
  resAppMemAlert: (usedMb, thresholdMb) =>
    `Orca app memory usage is ${usedMb}MB (threshold ${thresholdMb}MB).`,
  resCpuAlert: (cpu, pid) => `High CPU usage (${cpu}%, PID ${pid})`,
  resMemAlert: (memMb, pid) => `High memory usage (${memMb}MB, PID ${pid})`,
  resLoadFailed: (msg) => `Failed to load resource diagnostics: ${msg}`
}

const KO: UiStrings = {
  langToggleCode: 'KO',
  langToggleTitle: 'Switch to English',
  confluenceConnectedTitle: 'Confluence 연동됨 (설정)',
  confluenceSetupTitle: 'Confluence 연동 설정',
  confluenceSetupAria: 'Confluence 연동 설정',
  refresh: '새로고침',
  dismissAlert: '알림 닫기',

  confDrawerTitle: 'Confluence 연동 (선택 · 암호화 저장)',
  confConnected: '연동됨',
  confNotConnected: '미연동',
  confBaseUrlPlaceholder: '기본 URL (예: https://example.atlassian.net/wiki)',
  confBaseUrlAria: 'Confluence 기본 URL',
  confEmailPlaceholder: '계정 이메일 (Cloud용 · PAT 사용 시 비움)',
  confEmailAria: 'Confluence 이메일',
  confTokenPlaceholder: 'API 토큰 또는 PAT (OS 키체인에 암호화 저장)',
  confTokenAria: 'Confluence API 토큰',
  save: '저장',
  clearCredentials: '인증 삭제',
  confSavedNotice: 'Confluence 설정을 저장했습니다.',
  confClearedNotice: 'Confluence 인증 정보를 삭제했습니다.',

  pillWorkspaces: (n) => `워크스페이스 ${n}`,
  pillActive: (n) => `활성 ${n}`,
  pillIssuesDocs: (n) => `이슈·문서 ${n}`,
  pillUnread: (n) => `안읽음 ${n}`,
  pillUnlinked: (n) => `미연결 ${n}`,
  sessionBlockedAlert: (repo, title) => `${repo} / ${title} 세션이 막힘 상태입니다.`,

  searchGlobalPlaceholder: '워크스페이스·세션명·Jira·문서·메모 검색',
  searchAria: '검색',
  stateFilterAria: '상태 필터',
  stateFilterAll: '전체 상태',
  stateFilterActive: '활성(작업·대기·막힘)',
  stateFilterLinked: '이슈 연결됨',
  stateFilterUnlinked: '이슈 미연결',
  repoFilterAria: '저장소 필터',
  repoFilterAll: '전체 저장소',
  onlyWorkspacesWithSessions: '세션 있는 워크스페이스만 보기',

  tabsAria: '대시보드 탭',
  tabWorkspaces: (n) => `워크스페이스 (${n})`,
  tabIssues: (n) => `이슈별 (${n})`,
  tabMessages: '메시지',
  tabReplay: '다시보기',
  tabCommits: '커밋',
  tabResources: '자원',

  wsStatus: {
    todo: '할 일',
    'in-progress': '진행 중',
    'in-review': '리뷰 중',
    completed: '완료'
  },
  sessionState: {
    working: '작업 중',
    blocked: '막힘',
    waiting: '입력 대기',
    done: '완료',
    unknown: '미확인'
  },
  kindChat: '채팅',
  kindTerminal: '터미널',
  issueKind: {
    jira: 'Jira',
    'github-issue': 'GitHub 이슈',
    'github-pr': 'GitHub PR',
    confluence: 'Confluence',
    doc: '문서'
  },
  matchSource: {
    manual: '수동 지정',
    session: '세션 감지',
    linked: '워크스페이스 링크',
    branch: '브랜치',
    workspace: '워크스페이스 추정'
  },

  unlink: '연결 해제',
  unlinkAria: (key) => `${key} 연결 해제`,
  assigneeLabel: (name) => `담당자: ${name}`,
  focusTerminal: '터미널로 이동',
  openWorkspace: '워크스페이스 열기',
  replayTitle: '다시보기',
  linkIssueTitle: '이슈 연결',
  noLinkedIssues: '연결된 이슈 없음',
  pinInputPlaceholder: 'ENG-142, owner/repo#12, Confluence/문서 URL',
  pinInputAria: '이슈·문서 키 또는 URL',
  pinAction: '고정',
  latestMessage: (msg) => `최근 응답: ${msg}`,

  wsCurrent: '현재',
  wsUnread: '안읽음',
  wsPinned: '고정',
  wsSessionsMeta: (total, active) => `세션 ${total} (활성 ${active})`,
  wsTerminalsMeta: (count) => `터미널 ${count}`,
  open: '열기',
  markRead: '읽음 처리',
  markUnread: '안읽음 표시',
  manage: '관리',
  notePrefix: (comment) => `메모: ${comment}`,
  wsStatusLabel: '워크스페이스 상태',
  notePlaceholder: '메모 입력 (비우면 삭제)',
  noteAria: '메모 입력',
  saveNote: '메모 저장',
  wsNamePlaceholder: '워크스페이스 이름',
  wsNameAria: '이름 입력',
  renameWs: '이름 변경',
  refPlaceholder: 'Jira 키 또는 이슈·문서 URL',
  refAria: '참조 입력',
  addRef: '참조 추가',
  noSessionsInWs: '소속 세션이 없습니다.',
  emptyWorkspacesTitle: '표시할 워크스페이스가 없습니다',
  emptyWorkspacesDesc: '필터를 바꾸거나 새로고침해 보세요.',

  emptyIssuesTitle: '연결된 이슈·문서가 없습니다',
  emptyIssuesDesc: '워크스페이스 또는 세션 카드에서 티켓·문서를 연결해 보세요.',
  issueGroupActive: '활성 이슈 · 문서',
  issueGroupActiveMeta: '세션 연결됨',
  issueGroupOther: '기타 / 완료',
  issueGroupOtherMeta: '연결 항목',
  issueSessionsCount: (n) => `· 세션 ${n}`,

  inboxNotLoaded: '메시지함을 불러오지 않았습니다',
  load: '불러오기',
  messagesCount: (n) => `메시지 ${n}`,
  workersCount: (n) => `워커 ${n}`,
  inboxSearchPlaceholder: '발신자·수신자·제목·본문 검색',
  inboxSearchAria: '메시지 검색',
  colAgent: '에이전트',
  colState: '상태',
  colLiveness: '생존',
  colDispatch: 'Dispatch',
  emptyMessagesTitle: '오케스트레이션 메시지가 없습니다',
  emptyMessagesDesc: 'orca orchestration send / reply 메시지가 여기에 표시됩니다.',
  notifCenterHeader: (n) => `알림 센터 · 최근 ${n}건`,
  markAllRead: '모두 읽음',
  unreadLabel: '안읽음',
  noBody: '(본문 없음)',
  bundledAlerts: (n) => ` · 알림 ${n}건 묶음`,
  collapse: '접기',
  expandDetails: '상세 보기',

  emptyReplaySessions: '다시볼 세션이 없습니다',
  selectSessionAria: '세션 선택',
  showToolCalls: '도구 호출 항목 표시',
  loadTranscript: '대화 불러오기',
  replayTruncatedNote: '최근 60개 항목만 표시합니다.',
  emptyReplayEntries: '표시할 대화 항목이 없습니다',
  toolLabel: '도구',
  terminalScreen: '터미널 화면',
  roleUser: '사용자',
  roleAssistant: '어시스턴트',

  emptyCommitWorkspaces: '조회할 워크스페이스가 없습니다',
  selectWorkspaceAria: '워크스페이스 선택',
  refreshGraph: '그래프 새로고침',
  commitsCount: (n) => `커밋 ${n}`,
  loadRecentCommits: '최근 커밋 불러오기',
  emptyCommits: '표시할 커밋이 없습니다',

  resourcesNotLoaded: '자원 현황을 불러오지 않았습니다',
  measure: '측정하기',
  resAppPill: (cpu, memMb) => `앱 ${cpu}% / ${memMb} MB`,
  resSessionsPill: (cpu, memMb) => `세션 합계 ${cpu}% / ${memMb} MB`,
  appMemoryBreakdownTitle: 'Orca 앱 메모리 구성',
  totalLabel: '합계',
  emptyResourceWorktrees: '실행 중인 워크스페이스 세션 프로세스가 없습니다',
  resWorktreeMeta: (cpu, memMb, procs) => `${cpu}% · ${memMb} MB · 프로세스 ${procs}`,
  colSession: '세션',
  colMemory: '메모리',

  noFrameApi: 'Orca frame API를 찾을 수 없습니다.',
  noteSaved: '메모를 저장했습니다.',
  wsRenamed: '워크스페이스 이름을 변경했습니다.',
  refAdded: (ref) => `${ref} 참조를 추가했습니다.`,
  agentLaunched: (agent) => `${agent} 세션을 시작했습니다.`,
  launchFailed: '실행에 실패했습니다.',
  sessionFocused: '세션으로 이동했습니다.',
  sessionFocusFailed: '이동하지 못했습니다.',
  statusBarText: (active, total, issues) => `세션 ${active}/${total} · 항목 ${issues}`,
  statusBarTooltip: (active, total, issues) =>
    `활성 세션 ${active}개, 전체 ${total}개, 추적 이슈·문서 ${issues}개`,
  focusAlreadyInWsChat:
    '이미 해당 워크스페이스에 있습니다. 채팅 탭 개별 포커스는 Orca API에서 아직 지원되지 않아 상단 탭에서 직접 선택해 주세요.',
  focusMovedToWsChat: '해당 워크스페이스로 이동했습니다. 채팅 탭은 워크스페이스 상단 탭에서 선택해 주세요.',
  focusMovedToWsTerminalClosed: '터미널 패널이 닫혀 있거나 분리되어 워크스페이스로만 이동했습니다.',
  focusMovedToWsChatShort: '워크스페이스로 이동했습니다. 채팅 탭은 상단 탭에서 선택해 주세요.',
  focusMovedToWsShort: '워크스페이스로 이동했습니다.',
  focusNoTarget: '이동할 터미널 또는 워크스페이스 정보가 없습니다.',
  invalidPinInput:
    '유효한 Jira 키(예: ENG-142), GitHub 이슈/PR(예: owner/repo#12), Confluence 페이지(CONF-123456) 또는 문서 URL을 입력해 주세요.',
  noWorkspaceToOpen: '열 수 있는 워크스페이스 정보가 없습니다.',
  emptyRefInput: 'Jira 키(예: ENG-142) 또는 이슈·PR·문서 URL을 입력해 주세요.',
  confStatusDraft: '초안',
  confStatusArchived: '보관됨',
  confStatusSpaceDoc: (space) => `${space} 문서`,
  confStatusPublished: '게시됨',
  workspaceLoadFailed: (msg) => `워크스페이스 조회 실패: ${msg}`,
  agentSessionFallback: (agent) => `${agent} 세션`,
  notionDocTitle: 'Notion 문서',
  replaySessionFallback: '세션',
  replayLoadFailed: (msg) => `대화 기록을 불러오지 못했습니다: ${msg}`,
  replayTerminalOnlyWarning: 'Orca 세션 ID가 없어 현재 터미널 화면 출력만 표시합니다.',
  replayTerminalReadFailed: (msg) => `터미널 출력을 읽지 못했습니다: ${msg}`,
  replayUnsupportedWarning: '다시보기를 지원하는 세션 ID 또는 터미널 핸들이 없습니다.',
  inboxLoadFailed: (msg) => `메시지함 조회 실패: ${msg}`,
  inboxNoSubject: '(제목 없음)',
  gitCommitsFailed: (msg) => `Git 커밋 이력을 읽지 못했습니다: ${msg}`,
  resParseFailed: 'Orca 메모리 진단 응답을 해석하지 못했습니다.',
  resAppTarget: 'Orca 앱',
  resAppMemAlert: (usedMb, thresholdMb) =>
    `Orca 앱 메모리 사용량이 ${usedMb}MB 입니다 (임계치 ${thresholdMb}MB).`,
  resCpuAlert: (cpu, pid) => `CPU 사용률 높음 (${cpu}%, PID ${pid})`,
  resMemAlert: (memMb, pid) => `메모리 사용량 높음 (${memMb}MB, PID ${pid})`,
  resLoadFailed: (msg) => `자원 진단을 불러오지 못했습니다: ${msg}`
}

export function getStrings(locale: Locale): UiStrings {
  return locale === 'ko' ? KO : EN
}
