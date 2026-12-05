// Pure, XSS-safe HTML renderer implementing the Stitch "Orca IDE Sidebar" design system.
import { iconSvg } from './icons'
import type {
  CommitDetail,
  CommitsSnapshot,
  DashboardSnapshot,
  InboxSnapshot,
  IssueGroup,
  IssueRef,
  IssueStatusCategory,
  MatchSource,
  ReplaySnapshot,
  ResourceSnapshot,
  SessionRecord,
  SessionState,
  WorkspaceRecord
} from './protocol'

export type TabKey = 'workspaces' | 'issues' | 'messages' | 'replay' | 'commits' | 'resources'

export interface PanelUiState {
  tab: TabKey
  snapshot: DashboardSnapshot | null
  loading: boolean
  busy: boolean
  error: string | null
  dismissedAlertKey: string | null
  query: string
  stateFilter: string
  repoFilter: string
  hideEmptyWorkspaces: boolean
  expandedWorkspaces: Record<string, boolean>
  managingWorkspaceId: string | null
  editingSessionId: string | null
  cardNotice: { sessionId: string; text: string; tone: 'accent' | 'warning' | 'danger' | 'success' } | null
  wsNotice: { workspaceId: string; text: string; tone: 'accent' | 'warning' | 'danger' | 'success' } | null
  wsDrafts: Record<string, { comment: string; name: string; ref: string }>
  pinDrafts: Record<string, string>

  // Optional Confluence credentials drawer
  showConfluenceAuth: boolean
  confBaseUrlDraft: string
  confEmailDraft: string
  confTokenDraft: string
  confNotice: { text: string; tone: 'success' | 'danger' | 'warning' } | null

  // Secondary tabs
  inbox: InboxSnapshot | null
  inboxLoading: boolean
  inboxQuery: string
  expandedMessageIds: Record<string, boolean>

  replay: ReplaySnapshot | null
  replayLoading: boolean
  replaySessionId: string
  replayShowTools: boolean

  commits: CommitsSnapshot | null
  commitsLoading: boolean
  commitsWorkspacePath: string
  commitDetail: CommitDetail | null
  commitDetailLoading: boolean

  resources: ResourceSnapshot | null
  resourcesLoading: boolean
  collapsedResWorktrees: Record<string, boolean>
}

export function esc(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function formatRelativeTime(ms: number | null | undefined, now = Date.now()): string {
  if (!ms || !Number.isFinite(ms)) return '-'
  const diffSec = Math.max(0, Math.floor((now - ms) / 1000))
  if (diffSec < 45) return '방금 전'
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}분 전`
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}시간 전`
  return `${Math.floor(diffSec / 86400)}일 전`
}

function formatIsoShort(iso: string): string {
  if (!iso) return '-'
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function isActiveState(state: SessionState): boolean {
  return state === 'working' || state === 'waiting' || state === 'blocked'
}

const WS_STATUS_LABEL: Record<string, string> = {
  todo: '할 일',
  'in-progress': '진행 중',
  'in-review': '리뷰 중',
  completed: '완료'
}

function wsStatusBadge(status: string): string {
  const label = WS_STATUS_LABEL[status] ?? status
  if (status === 'in-progress') {
    return `<span class="icon-badge icon-badge-md tone-success" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('play_circle', 'md')}</span>`
  }
  if (status === 'in-review') {
    return `<span class="icon-badge icon-badge-md tone-warning" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('hourglass_top', 'md')}</span>`
  }
  if (status === 'completed') {
    return `<span class="icon-badge icon-badge-md tone-success" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('check_circle', 'md')}</span>`
  }
  return `<span class="icon-badge icon-badge-md tone-neutral" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('radio_button_unchecked', 'md')}</span>`
}

function sessionStateBadge(state: SessionState): string {
  if (state === 'working') {
    return `<span class="icon-badge icon-badge-sm tone-success" title="작업 중" aria-label="작업 중">${iconSvg('play_circle', 'sm')}</span>`
  }
  if (state === 'blocked') {
    return `<span class="icon-badge icon-badge-sm tone-error" title="막힘" aria-label="막힘">${iconSvg('error', 'sm')}</span>`
  }
  if (state === 'waiting') {
    return `<span class="icon-badge icon-badge-sm tone-warning" title="입력 대기" aria-label="입력 대기">${iconSvg('hourglass_top', 'sm')}</span>`
  }
  if (state === 'done') {
    return `<span class="icon-badge icon-badge-sm tone-neutral" title="완료" aria-label="완료">${iconSvg('check_circle', 'sm')}</span>`
  }
  return `<span class="icon-badge icon-badge-sm tone-neutral" title="미확인" aria-label="미확인">${iconSvg('radio_button_unchecked', 'sm')}</span>`
}

function agentIconName(agent: string): string {
  const lower = agent.toLowerCase()
  if (lower.includes('codex') || lower.includes('cursor') || lower.includes('opencode')) return 'code'
  if (lower.includes('antigravity') || lower.includes('agy') || lower.includes('muse')) {
    return 'auto_awesome'
  }
  return 'smart_toy'
}

function agentBadge(agent: string): string {
  return `<span class="icon-badge icon-badge-sm tone-secondary" title="${esc(agent)}" aria-label="${esc(agent)}">${iconSvg(agentIconName(agent), 'sm')}</span>`
}

function kindBadge(kind: 'chat' | 'terminal'): string {
  const label = kind === 'chat' ? '채팅' : '터미널'
  const icon = kind === 'chat' ? 'chat_bubble' : 'terminal'
  return `<span class="icon-badge icon-badge-sm tone-neutral" title="${label}" aria-label="${label}">${iconSvg(icon, 'sm')}</span>`
}

function issueKindBadge(kind: IssueRef['kind']): string {
  if (kind === 'jira') {
    return `<span class="icon-badge icon-badge-sm tone-secondary" title="Jira" aria-label="Jira">${iconSvg('assignment', 'sm')}</span>`
  }
  if (kind === 'github-pr') {
    return `<span class="icon-badge icon-badge-sm tone-secondary" title="GitHub PR" aria-label="GitHub PR">${iconSvg('merge_type', 'sm')}</span>`
  }
  if (kind === 'confluence') {
    return `<span class="icon-badge icon-badge-sm tone-primary" title="Confluence" aria-label="Confluence">${iconSvg('menu_book', 'sm')}</span>`
  }
  if (kind === 'doc') {
    return `<span class="icon-badge icon-badge-sm tone-neutral" title="문서" aria-label="문서">${iconSvg('description', 'sm')}</span>`
  }
  return `<span class="icon-badge icon-badge-sm tone-secondary" title="GitHub 이슈" aria-label="GitHub 이슈">${iconSvg('adjust', 'sm')}</span>`
}

function issueStatusBadge(status: string | null, category: IssueStatusCategory): string {
  if (!status) return ''
  const tone =
    category === 'done'
      ? 'tone-success'
      : category === 'in-progress'
        ? 'tone-warning'
        : 'tone-neutral'
  const icon =
    category === 'done'
      ? 'check_circle'
      : category === 'in-progress'
        ? 'play_circle'
        : 'radio_button_unchecked'
  return `<span class="icon-badge icon-badge-sm ${tone}" title="${esc(status)}" aria-label="${esc(status)}">${iconSvg(icon, 'sm')}</span>`
}

const SOURCE_META: Record<MatchSource, { label: string; icon: string }> = {
  manual: { label: '수동 지정', icon: 'push_pin' },
  session: { label: '세션 감지', icon: 'sensors' },
  linked: { label: '워크스페이스 링크', icon: 'link' },
  branch: { label: '브랜치', icon: 'commit' },
  workspace: { label: '워크스페이스 추정', icon: 'folder_open' }
}

function issueSourceBadge(source: MatchSource): string {
  const meta = SOURCE_META[source]
  const tone = source === 'workspace' ? 'tone-warning' : 'tone-neutral'
  return `<span class="icon-badge icon-badge-sm ${tone}" title="${esc(meta.label)}" aria-label="${esc(meta.label)}">${iconSvg(meta.icon, 'sm')}</span>`
}

function matchesSearchSession(session: SessionRecord, q: string): boolean {
  if (!q) return true
  const needle = q.toLowerCase()
  const hay = [
    session.title,
    session.agent,
    session.repoName,
    session.workspaceName,
    session.branch ?? '',
    session.lastMessage ?? '',
    ...session.issues.flatMap((i) => [i.key, i.title ?? '', i.status ?? ''])
  ]
    .join(' ')
    .toLowerCase()
  return hay.includes(needle)
}

function matchesSearchWorkspace(ws: WorkspaceRecord, q: string): boolean {
  if (!q) return true
  const needle = q.toLowerCase()
  const hay = [
    ws.repoName,
    ws.name,
    ws.branch ?? '',
    ws.comment,
    ...ws.linkedIssues.flatMap((i) => [i.key, i.title ?? '', i.status ?? ''])
  ]
    .join(' ')
    .toLowerCase()
  return hay.includes(needle) || ws.sessions.some((s) => matchesSearchSession(s, q))
}

function filterSessions(sessions: SessionRecord[], state: PanelUiState): SessionRecord[] {
  const q = state.query.trim()
  return sessions.filter((s) => {
    if (state.repoFilter !== '__all__' && s.repoName !== state.repoFilter) return false
    if (state.stateFilter === 'active' && !isActiveState(s.state)) return false
    if (state.stateFilter === 'linked' && s.issues.length === 0) return false
    if (state.stateFilter === 'unassigned' && s.issues.length > 0) return false
    return matchesSearchSession(s, q)
  })
}

function filterWorkspaces(workspaces: WorkspaceRecord[], state: PanelUiState): WorkspaceRecord[] {
  const q = state.query.trim()
  return workspaces
    .filter((ws) => {
      if (state.repoFilter !== '__all__' && ws.repoName !== state.repoFilter) return false
      if (state.hideEmptyWorkspaces && ws.sessions.length === 0) return false
      if (!matchesSearchWorkspace(ws, q)) return false
      if (state.stateFilter === 'active') return ws.sessions.some((s) => isActiveState(s.state))
      if (state.stateFilter === 'linked') {
        return ws.linkedIssues.length > 0 || ws.sessions.some((s) => s.issues.length > 0)
      }
      if (state.stateFilter === 'unassigned') return ws.sessions.some((s) => s.issues.length === 0)
      return true
    })
    .map((ws) => ({
      ...ws,
      sessions: filterSessions(ws.sessions, state)
    }))
}

function filterIssueGroups(groups: IssueGroup[], state: PanelUiState): IssueGroup[] {
  const q = state.query.trim().toLowerCase()
  return groups
    .map((group) => ({
      issue: group.issue,
      sessions: group.sessions.filter((s) => {
        if (state.repoFilter !== '__all__' && s.repoName !== state.repoFilter) return false
        if (state.stateFilter === 'active' && !isActiveState(s.state)) return false
        return true
      })
    }))
    .filter((group) => {
      if (group.sessions.length === 0) return false
      if (!q) return true
      const text = `${group.issue.key} ${group.issue.title ?? ''} ${group.issue.status ?? ''}`.toLowerCase()
      return text.includes(q) || group.sessions.some((s) => matchesSearchSession(s, q))
    })
}

function renderIssueChip(
  issue: IssueRef,
  removeAttrs?: string
): string {
  const keyEl = issue.url
    ? `<a href="${esc(issue.url)}" data-action="open-external" data-url="${esc(issue.url)}" class="issue-link">${esc(issue.key)}</a>`
    : `<span class="mono-sm" style="font-weight:600">${esc(issue.key)}</span>`

  return `
    <div class="issue-chip-box">
      <div class="row-between">
        <div class="row-wrap">
          ${issueKindBadge(issue.kind)}
          ${keyEl}
          ${issueStatusBadge(issue.status, issue.statusCategory)}
          ${issueSourceBadge(issue.source)}
        </div>
        ${
          removeAttrs
            ? `<button type="button" class="icon-btn icon-btn-ghost" title="연결 해제" aria-label="${esc(issue.key)} 연결 해제" ${removeAttrs}>${iconSvg('close', 'sm')}</button>`
            : ''
        }
      </div>
      ${issue.title ? `<p class="body-sm">${esc(issue.title)}</p>` : ''}
      ${issue.assignee ? `<span class="body-sm body-muted">담당자: ${esc(issue.assignee)}</span>` : ''}
    </div>
  `
}

function renderSessionCard(session: SessionRecord, state: PanelUiState, now: number): string {
  const isLinking = state.editingSessionId === session.id
  const pinDraft = state.pinDrafts[session.id] ?? ''
  const canFocus = Boolean(session.terminalId || session.workspaceId || session.workspacePath)
  const focusTitle = session.terminalId ? '터미널로 이동' : '워크스페이스 열기'
  const localNote = state.cardNotice?.sessionId === session.id ? state.cardNotice : null

  return `
    <article class="session-card">
      <div class="row-between">
        <div class="row-inline" style="flex:1">
          ${sessionStateBadge(session.state)}
          ${agentBadge(session.agent)}
          ${kindBadge(session.kind)}
          <h3 class="title-sm truncate" title="${esc(session.title)}">${esc(session.title)}</h3>
        </div>
        <div class="row-inline" style="flex-shrink:0">
          ${
            canFocus
              ? `<button type="button" class="icon-btn icon-btn-ghost" title="${focusTitle}" aria-label="${focusTitle}" data-action="focus-session" data-session-id="${esc(session.id)}">${iconSvg('open_in_new', 'sm')}</button>`
              : ''
          }
          <button type="button" class="icon-btn icon-btn-ghost" title="다시보기" aria-label="다시보기" data-action="open-replay" data-session-id="${esc(session.id)}">${iconSvg('history', 'sm')}</button>
          <button type="button" class="icon-btn icon-btn-ghost ${isLinking ? 'icon-btn-active' : ''}" title="이슈 연결" aria-label="이슈 연결" data-action="toggle-session-link" data-session-id="${esc(session.id)}">${iconSvg('link', 'sm')}</button>
        </div>
      </div>

      ${
        session.issues.length > 0
          ? `<div class="stack-xs">${session.issues
              .map((issue) =>
                renderIssueChip(
                  issue,
                  issue.source === 'manual'
                    ? `data-action="unpin-issue" data-session-id="${esc(session.id)}" data-issue-id="${esc(issue.id)}"`
                    : undefined
                )
              )
              .join('')}</div>`
          : `<p class="body-sm body-muted tabular">연결된 이슈 없음 · ${esc(formatRelativeTime(session.updatedAt, now))}</p>`
      }

      ${
        isLinking
          ? `<form class="inline-form" data-form="pin-issue" data-session-id="${esc(session.id)}">
              <input type="text" class="field-input" placeholder="ENG-142, owner/repo#12, Confluence/문서 URL" aria-label="이슈·문서 키 또는 URL" data-draft="pin" data-session-id="${esc(session.id)}" value="${esc(pinDraft)}" ${state.busy ? 'disabled' : ''}>
              <button type="submit" class="icon-btn icon-btn-primary" title="고정" aria-label="고정" ${state.busy ? 'disabled' : ''}>${iconSvg('push_pin', 'sm')}</button>
            </form>`
          : ''
      }

      ${localNote ? `<p class="body-sm inline-note inline-note-${localNote.tone}">${esc(localNote.text)}</p>` : ''}

      ${
        session.lastMessage
          ? `<p class="body-sm body-muted truncate" title="${esc(session.lastMessage)}">최근 응답: ${esc(session.lastMessage)}</p>`
          : ''
      }
    </article>
  `
}

function renderWorkspaceCard(ws: WorkspaceRecord, state: PanelUiState, now: number): string {
  const defaultExpanded = ws.isActive || ws.sessions.length > 0 || ws.unread
  const expanded =
    ws.id in state.expandedWorkspaces ? state.expandedWorkspaces[ws.id] : defaultExpanded
  const isManaging = state.managingWorkspaceId === ws.id
  const activeCount = ws.sessions.filter((s) => isActiveState(s.state)).length
  const title =
    ws.repoName && ws.name && ws.repoName !== ws.name ? `${ws.repoName} / ${ws.name}` : ws.name

  const metaParts: string[] = []
  if (ws.isActive) metaParts.push('현재')
  if (ws.unread) metaParts.push('안읽음')
  metaParts.push(WS_STATUS_LABEL[ws.workspaceStatus] ?? ws.workspaceStatus)
  if (ws.branch) metaParts.push(ws.branch)
  metaParts.push(`세션 ${ws.sessions.length} (활성 ${activeCount})`)
  metaParts.push(`터미널 ${ws.liveTerminalCount}`)

  const draft = state.wsDrafts[ws.id] ?? { comment: ws.comment, name: ws.name, ref: '' }
  const localNote = state.wsNotice?.workspaceId === ws.id ? state.wsNotice : null

  return `
    <div class="section-card">
      <button type="button" class="section-header-btn ${expanded ? 'expanded' : ''}" data-action="toggle-ws" data-ws-id="${esc(ws.id)}" aria-expanded="${expanded}">
        <div class="row-between">
          <div class="row-inline" style="flex:1">
            ${iconSvg(expanded ? 'expand_more' : 'chevron_right', 'md')}
            <span class="title-sm truncate">${esc(title)}</span>
          </div>
          <span class="mono-sm body-muted" style="flex-shrink:0">${esc(formatRelativeTime(ws.lastActivityAt, now))}</span>
        </div>
        <div class="section-meta-line">${esc(metaParts.join(' · '))}</div>
      </button>

      ${
        expanded
          ? `<div class="section-body">
              <div class="row-between">
                <div class="row-wrap">
                  ${ws.isPinned ? `<span class="icon-badge icon-badge-md tone-neutral" title="고정" aria-label="고정">${iconSvg('push_pin', 'md')}</span>` : ''}
                  ${ws.isActive ? `<span class="icon-badge icon-badge-md tone-primary" title="현재" aria-label="현재">${iconSvg('radio_button_checked', 'md')}</span>` : ''}
                  ${ws.unread ? `<span class="icon-badge icon-badge-md tone-secondary" title="안읽음" aria-label="안읽음">${iconSvg('mark_chat_unread', 'md')}</span>` : ''}
                  ${wsStatusBadge(ws.workspaceStatus)}
                </div>
                <div class="row-inline">
                  <button type="button" class="icon-btn icon-btn-lg" title="열기" aria-label="열기" data-action="open-ws" data-ws-id="${esc(ws.id)}" ${state.busy ? 'disabled' : ''}>${iconSvg('open_in_new', 'lg')}</button>
                  <button type="button" class="icon-btn icon-btn-lg" title="${ws.unread ? '읽음 처리' : '안읽음 표시'}" aria-label="${ws.unread ? '읽음 처리' : '안읽음 표시'}" data-action="toggle-ws-unread" data-ws-id="${esc(ws.id)}" ${state.busy ? 'disabled' : ''}>${iconSvg(ws.unread ? 'mark_email_read' : 'mark_chat_unread', 'lg')}</button>
                  <button type="button" class="icon-btn icon-btn-lg ${isManaging ? 'icon-btn-active' : ''}" title="관리" aria-label="관리" data-action="toggle-ws-manage" data-ws-id="${esc(ws.id)}">${iconSvg('tune', 'lg')}</button>
                </div>
              </div>

              ${ws.comment ? `<div class="sub-box"><p class="body-sm body-muted">메모: ${esc(ws.comment)}</p></div>` : ''}

              ${
                isManaging
                  ? `<div class="sub-box stack-sm">
                      <div class="row-between">
                        <span class="label-sm body-muted">워크스페이스 상태</span>
                        <select class="field-select" style="width:auto" aria-label="워크스페이스 상태" data-change="ws-status" data-ws-id="${esc(ws.id)}" ${state.busy ? 'disabled' : ''}>
                          ${(['todo', 'in-progress', 'in-review', 'completed'] as const)
                            .map(
                              (opt) =>
                                `<option value="${opt}" ${ws.workspaceStatus === opt ? 'selected' : ''}>${WS_STATUS_LABEL[opt]}</option>`
                            )
                            .join('')}
                        </select>
                      </div>

                      <form class="inline-form" data-form="ws-comment" data-ws-id="${esc(ws.id)}">
                        <input type="text" class="field-input" placeholder="메모 입력 (비우면 삭제)" aria-label="메모 입력" data-ws-draft="comment" data-ws-id="${esc(ws.id)}" value="${esc(draft.comment)}" ${state.busy ? 'disabled' : ''}>
                        <button type="submit" class="icon-btn icon-btn-primary" title="메모 저장" aria-label="메모 저장" ${state.busy ? 'disabled' : ''}>${iconSvg('save', 'md')}</button>
                      </form>

                      <form class="inline-form" data-form="ws-rename" data-ws-id="${esc(ws.id)}">
                        <input type="text" class="field-input" placeholder="워크스페이스 이름" aria-label="이름 입력" data-ws-draft="name" data-ws-id="${esc(ws.id)}" value="${esc(draft.name)}" ${state.busy ? 'disabled' : ''}>
                        <button type="submit" class="icon-btn icon-btn-lg" title="이름 변경" aria-label="이름 변경" ${state.busy ? 'disabled' : ''}>${iconSvg('drive_file_rename_outline', 'md')}</button>
                      </form>

                      <form class="inline-form" data-form="ws-ref" data-ws-id="${esc(ws.id)}">
                        <input type="text" class="field-input" placeholder="Jira 키 또는 이슈·문서 URL" aria-label="참조 입력" data-ws-draft="ref" data-ws-id="${esc(ws.id)}" value="${esc(draft.ref)}" ${state.busy ? 'disabled' : ''}>
                        <button type="submit" class="icon-btn icon-btn-lg" title="참조 추가" aria-label="참조 추가" ${state.busy ? 'disabled' : ''}>${iconSvg('add_link', 'md')}</button>
                      </form>

                      <div class="row-wrap">
                        ${(
                          state.snapshot?.quickLaunchAgents ?? [
                            { id: 'claude', name: 'Claude' },
                            { id: 'codex', name: 'Codex' }
                          ]
                        )
                          .map(
                            (ag) =>
                              `<button type="button" class="btn-labeled" data-action="launch-agent" data-ws-id="${esc(ws.id)}" data-agent="${esc(ag.id)}" ${state.busy ? 'disabled' : ''}>${iconSvg(agentIconName(ag.id), 'md')}<span>${esc(ag.name)}</span></button>`
                          )
                          .join('')}
                      </div>
                    </div>`
                  : ''
              }

              ${localNote ? `<p class="body-sm inline-note inline-note-${localNote.tone}">${esc(localNote.text)}</p>` : ''}

              ${
                ws.linkedIssues.length > 0
                  ? `<div class="stack-xs">${ws.linkedIssues
                      .map((issue) =>
                        renderIssueChip(
                          issue,
                          `data-action="remove-ws-ref" data-ws-id="${esc(ws.id)}" data-ref="${esc(issue.url ?? issue.key)}"`
                        )
                      )
                      .join('')}</div>`
                  : ''
              }

              ${
                ws.sessions.length > 0
                  ? `<div class="stack-sm">${ws.sessions.map((s) => renderSessionCard(s, state, now)).join('')}</div>`
                  : `<p class="body-sm body-muted">소속 세션이 없습니다.</p>`
              }
            </div>`
          : ''
      }
    </div>
  `
}

function renderWorkspacesTab(state: PanelUiState, now: number): string {
  const data = state.snapshot
  if (!data) return renderSkeleton()
  const visible = filterWorkspaces(data.workspaces, state)
  if (visible.length === 0) {
    return `<div class="empty-box">${iconSvg('folder_open', 'lg')}<p class="title-sm">표시할 워크스페이스가 없습니다</p><p class="body-sm body-muted">필터를 바꾸거나 새로고침해 보세요.</p></div>`
  }
  return `<div class="stack-md">${visible.map((ws) => renderWorkspaceCard(ws, state, now)).join('')}</div>`
}

function renderIssuesTab(state: PanelUiState): string {
  const data = state.snapshot
  if (!data) return renderSkeleton()
  const visible = filterIssueGroups(data.issueGroups, state)
  if (visible.length === 0) {
    return `<div class="empty-box">${iconSvg('task_alt', 'lg')}<p class="title-sm">연결된 Jira 티켓·GitHub 이슈가 없습니다</p><p class="body-sm body-muted">워크스페이스 또는 세션 카드에서 티켓 키를 연결해 보세요.</p></div>`
  }
  return `<div class="stack-md">${visible
    .map((group) => {
      const issue = group.issue
      const heading = issue.title ? `${issue.key} ${issue.title}` : issue.key
      return `
        <article class="flat-card">
          <div class="stack-xs">
            <div class="row-between-start">
              <h3 class="title-sm">${esc(heading)}</h3>
              <span class="mono-sm body-muted" style="flex-shrink:0" title="참여 세션 ${group.sessions.length}개">${group.sessions.length}</span>
            </div>
            <div class="row-between">
              <div class="row-wrap">
                ${issueKindBadge(issue.kind)}
                ${issueStatusBadge(issue.status, issue.statusCategory)}
                ${issue.assignee ? `<span class="body-sm body-muted">담당자: ${esc(issue.assignee)}</span>` : ''}
              </div>
              ${
                issue.url
                  ? `<a href="${esc(issue.url)}" data-action="open-external" data-url="${esc(issue.url)}" class="icon-btn icon-btn-ghost" title="이슈 열기" aria-label="이슈 열기" style="color:var(--primary)">${iconSvg('open_in_new', 'sm')}</a>`
                  : ''
              }
            </div>
          </div>
          <div class="divider-top stack-xs">
            ${group.sessions
              .map(
                (s) => `
                <div class="row-between">
                  <div class="stack-xs" style="gap:2px;min-width:0;flex:1">
                    <div class="row-inline">
                      ${sessionStateBadge(s.state)}
                      <span class="body-sm truncate">${esc(s.title)}</span>
                    </div>
                    <span class="body-sm body-muted">${esc(`${s.repoName}/${s.workspaceName} · ${s.agent}`)}</span>
                  </div>
                  ${
                    s.terminalId || s.workspaceId || s.workspacePath
                      ? `<button type="button" class="icon-btn icon-btn-md" title="${s.terminalId ? '터미널 이동' : '워크스페이스'}" aria-label="${s.terminalId ? '터미널 이동' : '워크스페이스'}" data-action="focus-session" data-session-id="${esc(s.id)}">${iconSvg(s.terminalId ? 'open_in_new' : 'folder_open', 'sm')}</button>`
                      : ''
                  }
                </div>`
              )
              .join('')}
          </div>
        </article>
      `
    })
    .join('')}</div>`
}

function msgTypeBadge(type: string): string {
  if (type === 'escalation') {
    return `<span class="icon-badge icon-badge-sm tone-error" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('error', 'sm')}</span>`
  }
  if (type === 'worker_done' || type === 'handoff') {
    return `<span class="icon-badge icon-badge-sm tone-success" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('check_circle', 'sm')}</span>`
  }
  if (type === 'question') {
    return `<span class="icon-badge icon-badge-sm tone-warning" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('hourglass_top', 'sm')}</span>`
  }
  return `<span class="icon-badge icon-badge-sm tone-secondary" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('forum', 'sm')}</span>`
}

function renderMessagesTab(state: PanelUiState, now: number): string {
  if (state.inboxLoading && !state.inbox) return renderSkeleton()
  const data = state.inbox
  if (!data) {
    return `<div class="empty-box">${iconSvg('forum', 'lg')}<p class="title-sm">메시지함을 불러오지 않았습니다</p><button type="button" class="btn-labeled" data-action="refresh-inbox">${iconSvg('refresh', 'sm')}<span>불러오기</span></button></div>`
  }

  const q = state.inboxQuery.trim().toLowerCase()
  const filtered = data.messages.filter((m) => {
    if (!q) return true
    return `${m.subject} ${m.body} ${m.fromLabel} ${m.toLabel} ${m.type}`.toLowerCase().includes(q)
  })

  return `
    <div class="stack-md">
      <div class="row-between">
        <div class="row-wrap">
          <span class="pill pill-neutral">메시지 ${data.messages.length}</span>
          <span class="pill pill-neutral">워커 ${data.workers.length}</span>
          <span class="mono-sm body-muted">${esc(formatRelativeTime(data.generatedAt, now))}</span>
        </div>
        <button type="button" class="icon-btn icon-btn-lg" title="갱신" aria-label="갱신" data-action="refresh-inbox" ${state.inboxLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
      </div>

      <label class="search-wrap">
        ${iconSvg('search', 'md')}
        <input type="search" class="field-input field-input-search" placeholder="발신자·수신자·제목·본문 검색" aria-label="메시지 검색" data-input="inbox-query" value="${esc(state.inboxQuery)}">
      </label>

      ${data.warnings
        .map((w) => `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(w)}</span></div></div>`)
        .join('')}

      ${
        data.workers.length > 0
          ? `<div class="table-wrap">
              <table class="compact-table">
                <thead>
                  <tr><th>에이전트</th><th>상태</th><th>생존</th><th>Dispatch</th></tr>
                </thead>
                <tbody>
                  ${data.workers
                    .map(
                      (w) => `<tr>
                        <td>${esc(w.agent)}</td>
                        <td class="${w.state.includes('fail') || w.state.includes('block') ? 'text-error' : 'text-success'}">${esc(w.state)}</td>
                        <td class="mono-sm body-muted">${esc(w.liveness)}</td>
                        <td class="mono-sm body-muted">${esc(w.dispatchId)}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
          : ''
      }

      ${
        filtered.length === 0
          ? `<div class="empty-box">${iconSvg('forum', 'lg')}<p class="title-sm">오케스트레이션 메시지가 없습니다</p><p class="body-sm body-muted">orca orchestration send / reply 메시지가 여기에 표시됩니다.</p></div>`
          : `<div class="stack-sm">${filtered
              .map((m) => {
                const isLong = m.body.length > 180
                const isOpen = Boolean(state.expandedMessageIds[m.id])
                const text = isLong && !isOpen ? `${m.body.slice(0, 179)}…` : m.body
                return `
                  <article class="flat-card">
                    <div class="row-between-start">
                      <h3 class="title-sm">${esc(m.subject)}</h3>
                      <span class="mono-sm body-muted" style="flex-shrink:0">${esc(formatIsoShort(m.createdAt))}</span>
                    </div>
                    <div class="row-wrap">
                      ${msgTypeBadge(m.type)}
                      ${!m.read ? `<span class="icon-badge icon-badge-sm tone-secondary" title="미읽음" aria-label="미읽음">${iconSvg('mark_chat_unread', 'sm')}</span>` : ''}
                      <span class="body-sm body-muted">${esc(`${m.fromLabel} → ${m.toLabel}`)}</span>
                    </div>
                    <p class="body-sm pre-wrap">${esc(text || '(본문 없음)')}</p>
                    ${
                      isLong
                        ? `<div><button type="button" class="icon-btn icon-btn-ghost" style="color:var(--primary)" title="${isOpen ? '접기' : '전문 보기'}" aria-label="${isOpen ? '접기' : '전문 보기'}" data-action="toggle-msg" data-msg-id="${esc(m.id)}">${iconSvg(isOpen ? 'unfold_less' : 'unfold_more', 'sm')}</button></div>`
                        : ''
                    }
                  </article>
                `
              })
              .join('')}</div>`
      }
    </div>
  `
}

function renderReplayTab(state: PanelUiState): string {
  const sessions = state.snapshot?.sessions ?? []
  const current = sessions.find((s) => s.id === state.replaySessionId) ?? sessions[0] ?? null

  if (sessions.length === 0) {
    return `<div class="empty-box">${iconSvg('history', 'lg')}<p class="title-sm">다시볼 세션이 없습니다</p></div>`
  }

  const data = state.replay
  const entries = (data?.entries ?? []).filter((e) => state.replayShowTools || e.kind !== 'tool')

  return `
    <div class="stack-md">
      <div class="stack-xs">
        <div class="inline-form">
          <select class="field-select" aria-label="세션 선택" data-change="replay-session" ${state.replayLoading ? 'disabled' : ''}>
            ${sessions
              .map(
                (s) =>
                  `<option value="${esc(s.id)}" ${current?.id === s.id ? 'selected' : ''}>${esc(`[${s.repoName}] ${s.title} (${s.agent})`)}</option>`
              )
              .join('')}
          </select>
          <button type="button" class="icon-btn icon-btn-lg" title="갱신" aria-label="갱신" data-action="refresh-replay" ${state.replayLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
        </div>
        <label class="switch-row">
          <span class="body-sm body-muted">도구 호출 항목 표시</span>
          <input type="checkbox" data-change="replay-tools" ${state.replayShowTools ? 'checked' : ''}>
        </label>
      </div>

      ${
        state.replayLoading && !data
          ? renderSkeleton()
          : !data
            ? `<button type="button" class="btn-labeled" data-action="refresh-replay">${iconSvg('history', 'sm')}<span>대화 불러오기</span></button>`
            : `<div class="stack-sm">
                ${data.warning ? `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(data.warning)}</span></div></div>` : ''}
                ${data.truncated ? `<p class="body-sm body-muted">최근 60개 항목만 표시합니다.</p>` : ''}
                ${
                  entries.length === 0
                    ? `<div class="empty-box">${iconSvg('history', 'lg')}<p class="title-sm">표시할 대화 항목이 없습니다</p></div>`
                    : entries
                        .map((entry) => {
                          if (entry.kind === 'tool') {
                            return `<div class="tool-row">
                              <div class="row-inline" style="flex:1">
                                <span class="icon-badge icon-badge-sm tone-neutral" title="도구">${iconSvg('build', 'sm')}</span>
                                <span class="mono-sm truncate">${esc(entry.text)}</span>
                              </div>
                            </div>`
                          }
                          if (entry.kind === 'terminal') {
                            return `<div class="flat-card">
                              <span class="label-sm body-muted">터미널 화면</span>
                              <pre class="code-block"><code>${esc(entry.text)}</code></pre>
                            </div>`
                          }
                          const isUser = entry.role === 'user'
                          return `<div class="flat-card">
                            <span class="icon-badge icon-badge-sm ${isUser ? 'tone-secondary' : 'tone-primary'}" title="${isUser ? '사용자' : '어시스턴트'}">${iconSvg(isUser ? 'person' : 'smart_toy', 'sm')}</span>
                            <p class="body-sm pre-wrap">${esc(entry.text)}</p>
                          </div>`
                        })
                        .join('')
                }
              </div>`
      }
    </div>
  `
}

function renderCommitsTab(state: PanelUiState): string {
  const workspaces = state.snapshot?.workspaces ?? []
  const current = workspaces.find((w) => w.path === state.commitsWorkspacePath) ?? workspaces[0] ?? null

  if (workspaces.length === 0) {
    return `<div class="empty-box">${iconSvg('commit', 'lg')}<p class="title-sm">조회할 워크스페이스가 없습니다</p></div>`
  }

  const data = state.commits

  return `
    <div class="stack-md">
      <div class="stack-xs">
        <div class="inline-form">
          <select class="field-select" aria-label="워크스페이스 선택" data-change="commits-ws" ${state.commitsLoading ? 'disabled' : ''}>
            ${workspaces
              .map((w) => {
                const label = w.repoName !== w.name ? `${w.repoName} / ${w.name}` : w.name
                return `<option value="${esc(w.path)}" ${current?.path === w.path ? 'selected' : ''}>${esc(label)}</option>`
              })
              .join('')}
          </select>
          <button type="button" class="icon-btn icon-btn-lg" title="갱신" aria-label="갱신" data-action="refresh-commits" ${state.commitsLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
        </div>
        ${
          data
            ? `<div class="badge-row">
                ${data.branch ? `<span class="pill pill-neutral pill-mono">${esc(data.branch)}</span>` : ''}
                <span class="pill pill-neutral">커밋 ${data.commits.length}</span>
              </div>`
            : ''
        }
      </div>

      ${
        state.commitsLoading && !data
          ? renderSkeleton()
          : !data
            ? `<button type="button" class="btn-labeled" data-action="refresh-commits">${iconSvg('commit', 'sm')}<span>최근 커밋 불러오기</span></button>`
            : `<div class="stack-sm">
                ${data.warning ? `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(data.warning)}</span></div></div>` : ''}
                ${
                  data.commits.length === 0
                    ? `<div class="empty-box">${iconSvg('commit', 'lg')}<p class="title-sm">표시할 커밋이 없습니다</p></div>`
                    : data.commits
                        .map((c) => {
                          const isSelected = state.commitDetail?.hash === c.hash
                          return `
                            <article class="flat-card">
                              <div class="row-between-start">
                                <h3 class="title-sm">${esc(c.subject)}</h3>
                                <button type="button" class="icon-btn icon-btn-md ${isSelected ? 'icon-btn-active' : ''}" title="${isSelected ? '접기' : '상세'}" aria-label="${isSelected ? '접기' : '상세'}" data-action="toggle-commit" data-hash="${esc(c.hash)}" ${state.commitDetailLoading ? 'disabled' : ''}>${iconSvg(isSelected ? 'unfold_less' : 'unfold_more', 'sm')}</button>
                              </div>
                              <p class="mono-sm body-muted">${esc(`${c.shortHash} · ${c.author} · ${c.date}`)}</p>
                              ${
                                c.issues.length > 0
                                  ? `<div class="row-wrap">${c.issues.map((k) => `<span class="pill pill-secondary pill-mono">${esc(k)}</span>`).join('')}</div>`
                                  : ''
                              }
                              ${
                                isSelected && state.commitDetail
                                  ? `<div class="divider-top stack-xs">
                                      ${state.commitDetail.body ? `<p class="body-sm pre-wrap">${esc(state.commitDetail.body)}</p>` : ''}
                                      ${state.commitDetail.stat ? `<pre class="code-block"><code>${esc(state.commitDetail.stat)}</code></pre>` : ''}
                                    </div>`
                                  : ''
                              }
                            </article>
                          `
                        })
                        .join('')
                }
              </div>`
      }
    </div>
  `
}

function renderResourcesTab(state: PanelUiState, now: number): string {
  if (state.resourcesLoading && !state.resources) return renderSkeleton()
  const data = state.resources
  if (!data) {
    return `<div class="empty-box">${iconSvg('memory', 'lg')}<p class="title-sm">자원 현황을 불러오지 않았습니다</p><button type="button" class="btn-labeled" data-action="refresh-resources">${iconSvg('refresh', 'sm')}<span>측정하기</span></button></div>`
  }

  return `
    <div class="stack-md">
      <div class="row-between">
        <div class="row-wrap">
          <span class="pill pill-neutral pill-mono">앱 ${data.appCpu}% / ${data.appMemoryMb} MB</span>
          <span class="pill pill-neutral pill-mono">세션 합계 ${data.totalSessionsCpu}% / ${data.totalSessionsMemoryMb} MB</span>
          <span class="mono-sm body-muted">${esc(formatRelativeTime(data.generatedAt, now))}</span>
        </div>
        <button type="button" class="icon-btn icon-btn-lg" title="갱신" aria-label="갱신" data-action="refresh-resources" ${state.resourcesLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
      </div>

      ${data.warning ? `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(data.warning)}</span></div></div>` : ''}

      ${data.alerts
        .map(
          (a) =>
            `<div class="alert-banner ${a.level === 'danger' ? 'alert-danger' : 'alert-warning'} tabular"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(`${a.target}: ${a.message}`)}</span></div></div>`
        )
        .join('')}

      <div class="flat-card tabular">
        <h3 class="title-sm">Orca 앱 메모리 구성</h3>
        <dl class="kv-grid">
          <div class="kv-cell"><dt class="body-sm body-muted">Main</dt><dd class="mono-sm">${data.appBreakdown.mainMb} MB</dd></div>
          <div class="kv-cell"><dt class="body-sm body-muted">Renderer</dt><dd class="mono-sm">${data.appBreakdown.rendererMb} MB</dd></div>
          <div class="kv-cell"><dt class="body-sm body-muted">Other</dt><dd class="mono-sm">${data.appBreakdown.otherMb} MB</dd></div>
          <div class="kv-cell"><dt class="label-sm">합계</dt><dd class="mono-sm" style="font-weight:600">${data.appMemoryMb} MB</dd></div>
        </dl>
      </div>

      ${
        data.worktrees.length === 0
          ? `<div class="empty-box">${iconSvg('memory', 'lg')}<p class="title-sm">실행 중인 워크스페이스 세션 프로세스가 없습니다</p></div>`
          : `<div class="stack-sm">${data.worktrees
              .map((wt) => {
                const collapsed = Boolean(state.collapsedResWorktrees[wt.worktreeId])
                return `
                  <div class="section-card">
                    <button type="button" class="section-header-btn ${!collapsed ? 'expanded' : ''}" data-action="toggle-res-wt" data-wt-id="${esc(wt.worktreeId)}">
                      <div class="row-between">
                        <span class="title-sm truncate">${esc(`${wt.repoName} / ${wt.worktreeName}`)}</span>
                        <span class="mono-sm body-muted" style="flex-shrink:0">${wt.cpu}% · ${wt.memoryMb} MB · 프로세스 ${wt.sessions.length}</span>
                      </div>
                    </button>
                    ${
                      !collapsed
                        ? `<div class="table-wrap-flush">
                            <table class="compact-table">
                              <thead>
                                <tr>
                                  <th>세션</th>
                                  <th>에이전트</th>
                                  <th class="text-right">PID</th>
                                  <th class="text-right">CPU%</th>
                                  <th class="text-right">메모리</th>
                                </tr>
                              </thead>
                              <tbody>
                                ${wt.sessions
                                  .map(
                                    (s) => `<tr>
                                      <td>${esc(s.title)}</td>
                                      <td class="body-muted">${esc(s.agent)}</td>
                                      <td class="mono-sm body-muted text-right">${s.pid}</td>
                                      <td class="mono-sm text-right ${s.cpu >= data.cpuAlertThresholdPct ? 'text-error' : ''}">${s.cpu}%</td>
                                      <td class="mono-sm text-right ${s.memoryMb >= data.sessionMemoryAlertMb ? 'text-error' : ''}">${s.memoryMb} MB</td>
                                    </tr>`
                                  )
                                  .join('')}
                              </tbody>
                            </table>
                          </div>`
                        : ''
                    }
                  </div>
                `
              })
              .join('')}</div>`
      }
    </div>
  `
}

function renderSkeleton(): string {
  return `
    <div class="flat-card stack-sm">
      <div class="skeleton-line" style="width:55%"></div>
      <div class="skeleton-line" style="width:90%"></div>
      <div class="skeleton-line" style="width:72%"></div>
    </div>
  `
}

export function renderPanelHtml(state: PanelUiState, now = Date.now()): string {
  const data = state.snapshot
  const wsCount = data?.workspaces.length ?? 0
  const issueCount = data?.issueGroups.length ?? 0
  const activeCount = data ? data.sessions.filter((s) => isActiveState(s.state)).length : 0
  const unreadCount = data ? data.workspaces.filter((w) => w.unread).length : 0
  const unassignedCount = data?.unassignedCount ?? 0

  const blockedSession = data?.sessions.find((s) => s.state === 'blocked')
  const alertText =
    state.error ??
    data?.warnings[0] ??
    (blockedSession ? `${blockedSession.repoName} / ${blockedSession.title} 세션이 막힘 상태입니다.` : null)
  const alertTone = state.error ? 'alert-danger' : 'alert-warning'
  const showAlert = Boolean(alertText && alertText !== state.dismissedAlertKey)

  const repoNames = data
    ? [
        ...new Set(
          [...data.workspaces.map((w) => w.repoName), ...data.sessions.map((s) => s.repoName)].filter(
            (n) => n && n !== '-'
          )
        )
      ].sort()
    : []

  const tabBody =
    state.tab === 'workspaces'
      ? renderWorkspacesTab(state, now)
      : state.tab === 'issues'
        ? renderIssuesTab(state)
        : state.tab === 'messages'
          ? renderMessagesTab(state, now)
          : state.tab === 'replay'
            ? renderReplayTab(state)
            : state.tab === 'commits'
              ? renderCommitsTab(state)
              : renderResourcesTab(state, now)

  const tabBtn = (key: TabKey, icon: string, title: string, count?: number): string => {
    const active = state.tab === key
    return `<button type="button" role="tab" class="tab-btn ${active ? 'active' : ''}" aria-selected="${active}" title="${esc(title)}" aria-label="${esc(title)}" data-action="switch-tab" data-tab="${key}">
      ${iconSvg(icon, 'lg')}
      ${typeof count === 'number' ? `<span class="mono-sm">${count}</span>` : ''}
    </button>`
  }

  return `
    <div class="app-shell">
      <div class="top-fixed">
        <div class="header-row">
          <h1 class="title-md truncate">Session &amp; Issue Dashboard</h1>
          <div class="row-inline" style="flex-shrink:0">
            <button type="button" class="icon-btn icon-btn-lg ${state.showConfluenceAuth ? 'icon-btn-active' : ''}" title="${data?.confluenceConfigured ? 'Confluence 연동됨 (설정)' : 'Confluence 연동 설정'}" aria-label="Confluence 연동 설정" data-action="toggle-confluence-auth">
              ${iconSvg('menu_book', 'lg')}
            </button>
            <button type="button" class="icon-btn icon-btn-lg" title="새로고침" aria-label="새로고침" data-action="refresh-all" ${state.loading ? 'disabled' : ''}>
              ${iconSvg('refresh', 'lg')}
            </button>
          </div>
        </div>

        ${
          state.showConfluenceAuth
            ? `<form class="sub-box stack-xs" data-form="confluence-auth">
                <div class="row-between">
                  <span class="label-sm">Confluence 연동 (선택 · 암호화 저장)</span>
                  ${data?.confluenceConfigured ? '<span class="pill pill-success">연동됨</span>' : '<span class="pill pill-neutral">미연동</span>'}
                </div>
                <input type="url" class="field-input" placeholder="기본 URL (예: https://example.atlassian.net/wiki)" aria-label="Confluence 기본 URL" data-conf-draft="baseUrl" value="${esc(state.confBaseUrlDraft || data?.confluenceBaseUrl || '')}" ${state.busy ? 'disabled' : ''}>
                <input type="email" class="field-input" placeholder="계정 이메일 (Cloud용 · PAT 사용 시 비움)" aria-label="Confluence 이메일" data-conf-draft="email" value="${esc(state.confEmailDraft)}" ${state.busy ? 'disabled' : ''}>
                <input type="password" class="field-input" placeholder="API 토큰 또는 PAT (OS 키체인에 암호화 저장)" aria-label="Confluence API 토큰" data-conf-draft="token" value="${esc(state.confTokenDraft)}" ${state.busy ? 'disabled' : ''}>
                <div class="row-between">
                  <button type="submit" class="btn-labeled" ${state.busy ? 'disabled' : ''}>${iconSvg('save', 'sm')}<span>저장</span></button>
                  ${
                    data?.confluenceConfigured
                      ? `<button type="button" class="btn-labeled" data-action="clear-confluence-auth" ${state.busy ? 'disabled' : ''}>${iconSvg('close', 'sm')}<span>인증 삭제</span></button>`
                      : ''
                  }
                </div>
                ${state.confNotice ? `<p class="body-sm inline-note inline-note-${state.confNotice.tone}">${esc(state.confNotice.text)}</p>` : ''}
              </form>`
            : ''
        }

        ${
          data
            ? `<div class="badge-row">
                <span class="pill pill-neutral">워크스페이스 ${wsCount}</span>
                <span class="pill ${activeCount > 0 ? 'pill-success' : 'pill-neutral'}">활성 ${activeCount}</span>
                <span class="pill pill-neutral">이슈·문서 ${issueCount}</span>
                ${unreadCount > 0 ? `<span class="pill pill-secondary">안읽음 ${unreadCount}</span>` : ''}
                ${unassignedCount > 0 ? `<span class="pill pill-warning">미연결 ${unassignedCount}</span>` : ''}
              </div>`
            : ''
        }

        ${
          showAlert
            ? `<div role="alert" class="alert-banner ${alertTone}">
                <div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(alertText)}</span></div>
                <button type="button" class="icon-btn icon-btn-ghost" title="알림 닫기" aria-label="알림 닫기" data-action="dismiss-alert" data-alert-key="${esc(alertText)}">${iconSvg('close', 'sm')}</button>
              </div>`
            : ''
        }

        <div class="filter-stack">
          <label class="search-wrap">
            ${iconSvg('search', 'md')}
            <input type="search" class="field-input field-input-search" placeholder="워크스페이스·세션명·Jira·문서·메모 검색" aria-label="검색" data-input="global-query" value="${esc(state.query)}">
          </label>
          <div class="filter-grid">
            <select class="field-select" aria-label="상태 필터" data-change="state-filter">
              <option value="all" ${state.stateFilter === 'all' ? 'selected' : ''}>전체 상태</option>
              <option value="active" ${state.stateFilter === 'active' ? 'selected' : ''}>활성(작업·대기·막힘)</option>
              <option value="linked" ${state.stateFilter === 'linked' ? 'selected' : ''}>이슈 연결됨</option>
              <option value="unassigned" ${state.stateFilter === 'unassigned' ? 'selected' : ''}>이슈 미연결</option>
            </select>
            <select class="field-select" aria-label="저장소 필터" data-change="repo-filter">
              <option value="__all__" ${state.repoFilter === '__all__' ? 'selected' : ''}>전체 저장소</option>
              ${repoNames
                .map((r) => `<option value="${esc(r)}" ${state.repoFilter === r ? 'selected' : ''}>${esc(r)}</option>`)
                .join('')}
            </select>
          </div>
          ${
            state.tab === 'workspaces'
              ? `<label class="switch-row">
                  <span class="body-sm body-muted">세션 있는 워크스페이스만 보기</span>
                  <input type="checkbox" data-change="hide-empty-ws" ${state.hideEmptyWorkspaces ? 'checked' : ''}>
                </label>`
              : ''
          }
        </div>
      </div>

      <nav class="tab-bar" role="tablist" aria-label="대시보드 탭">
        ${tabBtn('workspaces', 'folder_open', `워크스페이스 (${wsCount})`, wsCount)}
        ${tabBtn('issues', 'task_alt', `이슈별 (${issueCount})`, issueCount)}
        ${tabBtn('messages', 'forum', '메시지')}
        ${tabBtn('replay', 'history', '다시보기')}
        ${tabBtn('commits', 'commit', '커밋')}
        ${tabBtn('resources', 'memory', '자원')}
      </nav>

      <div class="tab-scroll" id="tab-scroll">
        ${tabBody}
      </div>
    </div>
  `
}
