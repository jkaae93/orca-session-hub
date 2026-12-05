// Pure, XSS-safe HTML renderer implementing the Stitch "Orca IDE Sidebar" design system.
import { formatRelativeTimeLocalized, getStrings, resolveLocale, type Locale, type UiStrings } from './i18n'
import { agentIconSvg, iconSvg, resolveAgentProvider } from './icons'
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
  locale?: Locale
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
  readMessageIds: Record<string, boolean>
  collapsedIssueGroups: Record<string, boolean>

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

export function formatRelativeTime(
  ms: number | null | undefined,
  now = Date.now(),
  locale: Locale = 'en'
): string {
  return formatRelativeTimeLocalized(ms, locale, now)
}

function getStateLocale(state: PanelUiState): Locale {
  return state.locale ?? state.snapshot?.locale ?? resolveLocale('auto')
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

function wsStatusLabel(status: string, t: UiStrings): string {
  return (t.wsStatus as Record<string, string>)[status] ?? status
}

function wsStatusBadge(status: string, t: UiStrings): string {
  const label = wsStatusLabel(status, t)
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

function sessionStateBadge(state: SessionState, t: UiStrings): string {
  const label = t.sessionState[state] ?? t.sessionState.unknown
  if (state === 'working') {
    return `<span class="icon-badge icon-badge-sm tone-success" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('play_circle', 'sm')}</span>`
  }
  if (state === 'blocked') {
    return `<span class="icon-badge icon-badge-sm tone-error" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('error', 'sm')}</span>`
  }
  if (state === 'waiting') {
    return `<span class="icon-badge icon-badge-sm tone-warning" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('hourglass_top', 'sm')}</span>`
  }
  if (state === 'done') {
    return `<span class="icon-badge icon-badge-sm tone-neutral" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('check_circle', 'sm')}</span>`
  }
  return `<span class="icon-badge icon-badge-sm tone-neutral" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('radio_button_unchecked', 'sm')}</span>`
}

function agentBadge(agent: string): string {
  const provider = resolveAgentProvider(agent)
  return `<span class="icon-badge icon-badge-sm agent-provider-${provider}" title="${esc(agent)}" aria-label="${esc(agent)}">${agentIconSvg(agent, 'sm')}</span>`
}

function agentInlineIcon(agent: string): string {
  const provider = resolveAgentProvider(agent)
  return `<span class="agent-inline-glyph agent-color-${provider}" title="${esc(agent)}" aria-hidden="true">${agentIconSvg(agent, 'sm')}</span>`
}

function kindBadge(kind: 'chat' | 'terminal', t: UiStrings): string {
  const label = kind === 'chat' ? t.kindChat : t.kindTerminal
  const icon = kind === 'chat' ? 'chat_bubble' : 'terminal'
  return `<span class="icon-badge icon-badge-sm tone-neutral" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg(icon, 'sm')}</span>`
}

function issueKindBadge(kind: IssueRef['kind'], t: UiStrings): string {
  const label = t.issueKind[kind]
  if (kind === 'jira') {
    return `<span class="icon-badge icon-badge-sm tone-secondary" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('assignment', 'sm')}</span>`
  }
  if (kind === 'github-pr') {
    return `<span class="icon-badge icon-badge-sm tone-secondary" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('merge_type', 'sm')}</span>`
  }
  if (kind === 'confluence') {
    return `<span class="icon-badge icon-badge-sm tone-primary" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('menu_book', 'sm')}</span>`
  }
  if (kind === 'doc') {
    return `<span class="icon-badge icon-badge-sm tone-neutral" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('description', 'sm')}</span>`
  }
  return `<span class="icon-badge icon-badge-sm tone-secondary" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg('adjust', 'sm')}</span>`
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

const SOURCE_ICON: Record<MatchSource, string> = {
  manual: 'push_pin',
  session: 'sensors',
  linked: 'link',
  branch: 'commit',
  workspace: 'folder_open'
}

function issueSourceBadge(source: MatchSource, t: UiStrings): string {
  const label = t.matchSource[source]
  const tone = source === 'workspace' ? 'tone-warning' : 'tone-neutral'
  return `<span class="icon-badge icon-badge-sm ${tone}" title="${esc(label)}" aria-label="${esc(label)}">${iconSvg(SOURCE_ICON[source], 'sm')}</span>`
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
  t: UiStrings,
  removeAttrs?: string
): string {
  const keyEl = issue.url
    ? `<a href="${esc(issue.url)}" data-action="open-external" data-url="${esc(issue.url)}" class="issue-link">${esc(issue.key)}</a>`
    : `<span class="mono-sm" style="font-weight:600">${esc(issue.key)}</span>`

  return `
    <div class="issue-chip-box">
      <div class="row-between">
        <div class="row-wrap">
          ${issueKindBadge(issue.kind, t)}
          ${keyEl}
          ${issueStatusBadge(issue.status, issue.statusCategory)}
          ${issueSourceBadge(issue.source, t)}
        </div>
        ${
          removeAttrs
            ? `<button type="button" class="icon-btn icon-btn-ghost" title="${esc(t.unlink)}" aria-label="${esc(t.unlinkAria(issue.key))}" ${removeAttrs}>${iconSvg('close', 'sm')}</button>`
            : ''
        }
      </div>
      ${issue.title ? `<p class="body-sm">${esc(issue.title)}</p>` : ''}
      ${issue.assignee ? `<span class="body-sm body-muted">${esc(t.assigneeLabel(issue.assignee))}</span>` : ''}
    </div>
  `
}

function renderSessionCard(
  session: SessionRecord,
  state: PanelUiState,
  now: number,
  locale: Locale,
  t: UiStrings
): string {
  const isLinking = state.editingSessionId === session.id
  const pinDraft = state.pinDrafts[session.id] ?? ''
  const canFocus = Boolean(session.terminalId || session.workspaceId || session.workspacePath)
  const focusTitle = session.terminalId ? t.focusTerminal : t.openWorkspace
  const localNote = state.cardNotice?.sessionId === session.id ? state.cardNotice : null

  return `
    <article class="session-card">
      <div class="row-between">
        <div class="row-inline" style="flex:1">
          ${sessionStateBadge(session.state, t)}
          ${agentBadge(session.agent)}
          ${kindBadge(session.kind, t)}
          <h3 class="title-sm truncate" title="${esc(session.title)}">${esc(session.title)}</h3>
        </div>
        <div class="row-inline" style="flex-shrink:0">
          ${
            canFocus
              ? `<button type="button" class="icon-btn icon-btn-ghost" title="${esc(focusTitle)}" aria-label="${esc(focusTitle)}" data-action="focus-session" data-session-id="${esc(session.id)}">${iconSvg('open_in_new', 'sm')}</button>`
              : ''
          }
          <button type="button" class="icon-btn icon-btn-ghost" title="${esc(t.replayTitle)}" aria-label="${esc(t.replayTitle)}" data-action="open-replay" data-session-id="${esc(session.id)}">${iconSvg('history', 'sm')}</button>
          <button type="button" class="icon-btn icon-btn-ghost ${isLinking ? 'icon-btn-active' : ''}" title="${esc(t.linkIssueTitle)}" aria-label="${esc(t.linkIssueTitle)}" data-action="toggle-session-link" data-session-id="${esc(session.id)}">${iconSvg('link', 'sm')}</button>
        </div>
      </div>

      ${
        session.issues.length > 0
          ? `<div class="stack-xs">${session.issues
              .map((issue) =>
                renderIssueChip(
                  issue,
                  t,
                  issue.source === 'manual'
                    ? `data-action="unpin-issue" data-session-id="${esc(session.id)}" data-issue-id="${esc(issue.id)}"`
                    : undefined
                )
              )
              .join('')}</div>`
          : `<p class="body-sm body-muted tabular">${esc(t.noLinkedIssues)} · ${esc(formatRelativeTime(session.updatedAt, now, locale))}</p>`
      }

      ${
        isLinking
          ? `<form class="inline-form" data-form="pin-issue" data-session-id="${esc(session.id)}">
              <input type="text" class="field-input" placeholder="${esc(t.pinInputPlaceholder)}" aria-label="${esc(t.pinInputAria)}" data-draft="pin" data-session-id="${esc(session.id)}" value="${esc(pinDraft)}" ${state.busy ? 'disabled' : ''}>
              <button type="submit" class="icon-btn icon-btn-primary" title="${esc(t.pinAction)}" aria-label="${esc(t.pinAction)}" ${state.busy ? 'disabled' : ''}>${iconSvg('push_pin', 'sm')}</button>
            </form>`
          : ''
      }

      ${localNote ? `<p class="body-sm inline-note inline-note-${localNote.tone}">${esc(localNote.text)}</p>` : ''}

      ${
        session.lastMessage
          ? `<p class="body-sm body-muted truncate" title="${esc(session.lastMessage)}">${esc(t.latestMessage(session.lastMessage))}</p>`
          : ''
      }
    </article>
  `
}

function renderWorkspaceCard(
  ws: WorkspaceRecord,
  state: PanelUiState,
  now: number,
  locale: Locale,
  t: UiStrings
): string {
  const defaultExpanded = ws.isActive || ws.sessions.length > 0 || ws.unread
  const expanded =
    ws.id in state.expandedWorkspaces ? state.expandedWorkspaces[ws.id] : defaultExpanded
  const isManaging = state.managingWorkspaceId === ws.id
  const activeCount = ws.sessions.filter((s) => isActiveState(s.state)).length
  const title =
    ws.repoName && ws.name && ws.repoName !== ws.name ? `${ws.repoName} / ${ws.name}` : ws.name

  const metaParts: string[] = []
  if (ws.isActive) metaParts.push(t.wsCurrent)
  if (ws.unread) metaParts.push(t.wsUnread)
  metaParts.push(wsStatusLabel(ws.workspaceStatus, t))
  if (ws.branch) metaParts.push(ws.branch)
  metaParts.push(t.wsSessionsMeta(ws.sessions.length, activeCount))
  metaParts.push(t.wsTerminalsMeta(ws.liveTerminalCount))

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
          <span class="mono-sm body-muted" style="flex-shrink:0">${esc(formatRelativeTime(ws.lastActivityAt, now, locale))}</span>
        </div>
        <div class="section-meta-line">${esc(metaParts.join(' · '))}</div>
      </button>

      ${
        expanded
          ? `<div class="section-body">
              <div class="row-between">
                <div class="row-wrap">
                  ${ws.isPinned ? `<span class="icon-badge icon-badge-md tone-neutral" title="${esc(t.wsPinned)}" aria-label="${esc(t.wsPinned)}">${iconSvg('push_pin', 'md')}</span>` : ''}
                  ${ws.isActive ? `<span class="icon-badge icon-badge-md tone-primary" title="${esc(t.wsCurrent)}" aria-label="${esc(t.wsCurrent)}">${iconSvg('radio_button_checked', 'md')}</span>` : ''}
                  ${ws.unread ? `<span class="icon-badge icon-badge-md tone-secondary" title="${esc(t.wsUnread)}" aria-label="${esc(t.wsUnread)}">${iconSvg('mark_chat_unread', 'md')}</span>` : ''}
                  ${wsStatusBadge(ws.workspaceStatus, t)}
                </div>
                <div class="row-inline">
                  <button type="button" class="icon-btn icon-btn-lg" title="${esc(t.open)}" aria-label="${esc(t.open)}" data-action="open-ws" data-ws-id="${esc(ws.id)}" ${state.busy ? 'disabled' : ''}>${iconSvg('open_in_new', 'lg')}</button>
                  <button type="button" class="icon-btn icon-btn-lg" title="${esc(ws.unread ? t.markRead : t.markUnread)}" aria-label="${esc(ws.unread ? t.markRead : t.markUnread)}" data-action="toggle-ws-unread" data-ws-id="${esc(ws.id)}" ${state.busy ? 'disabled' : ''}>${iconSvg(ws.unread ? 'mark_email_read' : 'mark_chat_unread', 'lg')}</button>
                  <button type="button" class="icon-btn icon-btn-lg ${isManaging ? 'icon-btn-active' : ''}" title="${esc(t.manage)}" aria-label="${esc(t.manage)}" data-action="toggle-ws-manage" data-ws-id="${esc(ws.id)}">${iconSvg('tune', 'lg')}</button>
                </div>
              </div>

              ${ws.comment ? `<div class="sub-box"><p class="body-sm body-muted">${esc(t.notePrefix(ws.comment))}</p></div>` : ''}

              ${
                isManaging
                  ? `<div class="sub-box stack-sm">
                      <div class="row-between">
                        <span class="label-sm body-muted">${esc(t.wsStatusLabel)}</span>
                        <select class="field-select" style="width:auto" aria-label="${esc(t.wsStatusLabel)}" data-change="ws-status" data-ws-id="${esc(ws.id)}" ${state.busy ? 'disabled' : ''}>
                          ${(['todo', 'in-progress', 'in-review', 'completed'] as const)
                            .map(
                              (opt) =>
                                `<option value="${opt}" ${ws.workspaceStatus === opt ? 'selected' : ''}>${esc(wsStatusLabel(opt, t))}</option>`
                            )
                            .join('')}
                        </select>
                      </div>

                      <form class="inline-form" data-form="ws-comment" data-ws-id="${esc(ws.id)}">
                        <input type="text" class="field-input" placeholder="${esc(t.notePlaceholder)}" aria-label="${esc(t.noteAria)}" data-ws-draft="comment" data-ws-id="${esc(ws.id)}" value="${esc(draft.comment)}" ${state.busy ? 'disabled' : ''}>
                        <button type="submit" class="icon-btn icon-btn-primary" title="${esc(t.saveNote)}" aria-label="${esc(t.saveNote)}" ${state.busy ? 'disabled' : ''}>${iconSvg('save', 'md')}</button>
                      </form>

                      <form class="inline-form" data-form="ws-rename" data-ws-id="${esc(ws.id)}">
                        <input type="text" class="field-input" placeholder="${esc(t.wsNamePlaceholder)}" aria-label="${esc(t.wsNameAria)}" data-ws-draft="name" data-ws-id="${esc(ws.id)}" value="${esc(draft.name)}" ${state.busy ? 'disabled' : ''}>
                        <button type="submit" class="icon-btn icon-btn-lg" title="${esc(t.renameWs)}" aria-label="${esc(t.renameWs)}" ${state.busy ? 'disabled' : ''}>${iconSvg('drive_file_rename_outline', 'md')}</button>
                      </form>

                      <form class="inline-form" data-form="ws-ref" data-ws-id="${esc(ws.id)}">
                        <input type="text" class="field-input" placeholder="${esc(t.refPlaceholder)}" aria-label="${esc(t.refAria)}" data-ws-draft="ref" data-ws-id="${esc(ws.id)}" value="${esc(draft.ref)}" ${state.busy ? 'disabled' : ''}>
                        <button type="submit" class="icon-btn icon-btn-lg" title="${esc(t.addRef)}" aria-label="${esc(t.addRef)}" ${state.busy ? 'disabled' : ''}>${iconSvg('add_link', 'md')}</button>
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
                              `<button type="button" class="btn-labeled" data-action="launch-agent" data-ws-id="${esc(ws.id)}" data-agent="${esc(ag.id)}" ${state.busy ? 'disabled' : ''}>${agentInlineIcon(ag.id)}<span>${esc(ag.name)}</span></button>`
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
                          t,
                          `data-action="remove-ws-ref" data-ws-id="${esc(ws.id)}" data-ref="${esc(issue.url ?? issue.key)}"`
                        )
                      )
                      .join('')}</div>`
                  : ''
              }

              ${
                ws.sessions.length > 0
                  ? `<div class="stack-sm">${ws.sessions.map((s) => renderSessionCard(s, state, now, locale, t)).join('')}</div>`
                  : `<p class="body-sm body-muted">${esc(t.noSessionsInWs)}</p>`
              }
            </div>`
          : ''
      }
    </div>
  `
}

function renderWorkspacesTab(
  state: PanelUiState,
  now: number,
  locale: Locale,
  t: UiStrings
): string {
  const data = state.snapshot
  if (!data) return renderSkeleton()
  const visible = filterWorkspaces(data.workspaces, state)
  if (visible.length === 0) {
    return `<div class="empty-box">${iconSvg('folder_open', 'lg')}<p class="title-sm">${esc(t.emptyWorkspacesTitle)}</p><p class="body-sm body-muted">${esc(t.emptyWorkspacesDesc)}</p></div>`
  }
  return `<div class="stack-md">${visible.map((ws) => renderWorkspaceCard(ws, state, now, locale, t)).join('')}</div>`
}

function formatTimeOnly(iso: string): string {
  if (!iso) return '-'
  const ms = Date.parse(iso)
  if (Number.isNaN(ms)) return iso
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function sessionDotClass(state: SessionState): string {
  if (state === 'working') return 'status-dot-success'
  if (state === 'waiting') return 'status-dot-warning'
  if (state === 'blocked') return 'status-dot-error'
  return 'status-dot-neutral'
}

function issueStatusPill(status: string | null, category: IssueStatusCategory): string {
  if (!status) return ''
  const cls =
    category === 'done'
      ? 'pill-success'
      : category === 'in-progress'
        ? 'pill-success'
        : category === 'todo'
          ? 'pill-neutral'
          : 'pill-warning'
  return `<span class="pill ${cls}" style="padding:0 4px">${esc(status)}</span>`
}

function renderIssueRow(group: IssueGroup, t: UiStrings): string {
  const issue = group.issue
  const kindIcon =
    issue.kind === 'jira'
      ? 'bookmark'
      : issue.kind === 'github-pr'
        ? 'merge_type'
        : issue.kind === 'confluence'
          ? 'menu_book'
          : issue.kind === 'doc'
            ? 'description'
            : 'adjust'
  const kindTone =
    issue.kind === 'confluence'
      ? 'tone-primary'
      : issue.kind === 'doc'
        ? 'tone-neutral'
        : 'tone-secondary'
  const kindTitle = t.issueKind[issue.kind]
  const initial = issue.assignee ? issue.assignee.trim().charAt(0).toUpperCase() : ''

  return `
    <div class="jira-row">
      <div class="row-between-start">
        <div class="row-inline" style="align-items:flex-start;flex:1">
          <span class="icon-badge icon-badge-sm ${kindTone}" style="margin-top:2px" title="${esc(kindTitle)}">${iconSvg(kindIcon, 'sm')}</span>
          <div class="stack-xs" style="gap:2px;min-width:0;flex:1">
            <div class="row-inline">
              ${
                issue.url
                  ? `<a href="${esc(issue.url)}" data-action="open-external" data-url="${esc(issue.url)}" class="issue-link" style="flex-shrink:0">${esc(issue.key)}</a>`
                  : `<span class="mono-sm" style="color:var(--primary);flex-shrink:0">${esc(issue.key)}</span>`
              }
              <span class="title-sm truncate">${esc(issue.title ?? issue.key)}</span>
            </div>
            <div class="row-wrap tabular">
              ${issueStatusPill(issue.status, issue.statusCategory)}
              ${
                issue.assignee
                  ? `<span class="row-inline body-sm body-muted" style="gap:3px"><span class="avatar-dot">${esc(initial)}</span><span>${esc(issue.assignee)}</span></span>`
                  : ''
              }
              <span class="mono-sm body-muted">${esc(t.issueSessionsCount(group.sessions.length))}</span>
            </div>
          </div>
        </div>
        ${
          issue.url
            ? `<a href="${esc(issue.url)}" data-action="open-external" data-url="${esc(issue.url)}" class="icon-btn icon-btn-ghost" title="${esc(t.open)}" aria-label="${esc(t.open)}" style="color:var(--primary)">${iconSvg('open_in_new', 'sm')}</a>`
            : ''
        }
      </div>
      ${group.sessions
        .map(
          (s) => `
          <div class="nested-session-row">
            <div class="row-inline" style="flex:1">
              <span class="status-dot ${sessionDotClass(s.state)}" title="${esc(t.sessionState[s.state] ?? s.state)}"></span>
              ${agentInlineIcon(s.agent)}
              <span class="mono-sm truncate">${esc(s.title)}</span>
              <span class="body-sm body-muted truncate">· ${esc(s.agent)}</span>
            </div>
            ${
              s.terminalId || s.workspaceId || s.workspacePath
                ? `<button type="button" class="icon-btn icon-btn-ghost" style="width:22px;height:22px" title="${esc(s.terminalId ? t.focusTerminal : t.openWorkspace)}" aria-label="${esc(s.terminalId ? t.focusTerminal : t.openWorkspace)}" data-action="focus-session" data-session-id="${esc(s.id)}">${iconSvg(s.terminalId ? 'open_in_new' : 'folder_open', 'sm')}</button>`
                : ''
            }
          </div>`
        )
        .join('')}
    </div>
  `
}

function renderIssuesTab(state: PanelUiState, t: UiStrings): string {
  const data = state.snapshot
  if (!data) return renderSkeleton()
  const visible = filterIssueGroups(data.issueGroups, state)
  if (visible.length === 0) {
    return `<div class="empty-box">${iconSvg('task_alt', 'lg')}<p class="title-sm">${esc(t.emptyIssuesTitle)}</p><p class="body-sm body-muted">${esc(t.emptyIssuesDesc)}</p></div>`
  }

  const activeGroups = visible.filter(
    (g) =>
      g.sessions.some((s) => isActiveState(s.state)) ||
      g.issue.statusCategory === 'in-progress'
  )
  const otherGroups = visible.filter((g) => !activeGroups.includes(g))

  const renderGroupBox = (
    key: string,
    title: string,
    rightLabel: string,
    items: IssueGroup[]
  ): string => {
    if (items.length === 0) return ''
    const collapsed = Boolean(state.collapsedIssueGroups[key])
    return `
      <div class="list-group-card">
        <button type="button" class="list-group-header ${collapsed ? 'collapsed' : ''}" data-action="toggle-issue-group" data-group-key="${key}">
          <div class="row-inline">
            ${iconSvg(collapsed ? 'chevron_right' : 'expand_more', 'sm')}
            <span class="label-md">${esc(title)}</span>
            <span class="pill pill-neutral pill-mono" style="padding:0 4px">${items.length}</span>
          </div>
          <span class="mono-sm body-muted">${esc(rightLabel)}</span>
        </button>
        ${!collapsed ? `<div class="list-group-rows">${items.map((g) => renderIssueRow(g, t)).join('')}</div>` : ''}
      </div>
    `
  }

  return `<div class="stack-md">
    ${renderGroupBox('active', t.issueGroupActive, t.issueGroupActiveMeta, activeGroups)}
    ${renderGroupBox('backlog', t.issueGroupOther, t.issueGroupOtherMeta, otherGroups)}
  </div>`
}

function msgTypeBadge(type: string): string {
  if (type === 'escalation') {
    return `<span class="icon-badge icon-badge-md tone-error" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('error', 'md')}</span>`
  }
  if (type === 'worker_done' || type === 'handoff') {
    return `<span class="icon-badge icon-badge-md tone-success" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('check_circle', 'md')}</span>`
  }
  if (type === 'question') {
    return `<span class="icon-badge icon-badge-md tone-warning" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('hourglass_top', 'md')}</span>`
  }
  return `<span class="icon-badge icon-badge-md tone-secondary" title="${esc(type)}" aria-label="${esc(type)}">${iconSvg('auto_awesome', 'md')}</span>`
}

function renderMessagesTab(
  state: PanelUiState,
  now: number,
  locale: Locale,
  t: UiStrings
): string {
  if (state.inboxLoading && !state.inbox) return renderSkeleton()
  const data = state.inbox
  if (!data) {
    return `<div class="empty-box">${iconSvg('forum', 'lg')}<p class="title-sm">${esc(t.inboxNotLoaded)}</p><button type="button" class="btn-labeled" data-action="refresh-inbox">${iconSvg('refresh', 'sm')}<span>${esc(t.load)}</span></button></div>`
  }

  const q = state.inboxQuery.trim().toLowerCase()
  const filtered = data.messages.filter((m) => {
    if (!q) return true
    return `${m.subject} ${m.body} ${m.fromLabel} ${m.toLabel} ${m.type}`.toLowerCase().includes(q)
  })

  // Group notifications by threadId so repeated thread updates stack cleanly
  const threadStacks: { head: (typeof filtered)[number]; extras: (typeof filtered)[number][] }[] = []
  const stackByThread = new Map<string, number>()
  for (const m of filtered) {
    const tKey = m.threadId ? `${m.threadId}:${m.fromHandle}` : null
    if (tKey && stackByThread.has(tKey)) {
      threadStacks[stackByThread.get(tKey)!].extras.push(m)
    } else {
      if (tKey) stackByThread.set(tKey, threadStacks.length)
      threadStacks.push({ head: m, extras: [] })
    }
  }

  const hasUnread = filtered.some((m) => !m.read && !state.readMessageIds[m.id])

  return `
    <div class="stack-md">
      <div class="row-between">
        <div class="row-wrap">
          <span class="pill pill-neutral">${esc(t.messagesCount(data.messages.length))}</span>
          <span class="pill pill-neutral">${esc(t.workersCount(data.workers.length))}</span>
          <span class="mono-sm body-muted">${esc(formatRelativeTime(data.generatedAt, now, locale))}</span>
        </div>
        <button type="button" class="icon-btn icon-btn-lg" title="${esc(t.refresh)}" aria-label="${esc(t.refresh)}" data-action="refresh-inbox" ${state.inboxLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
      </div>

      <label class="search-wrap">
        ${iconSvg('search', 'md')}
        <input type="search" class="field-input field-input-search" placeholder="${esc(t.inboxSearchPlaceholder)}" aria-label="${esc(t.inboxSearchAria)}" data-input="inbox-query" value="${esc(state.inboxQuery)}">
      </label>

      ${data.warnings
        .map((w) => `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(w)}</span></div></div>`)
        .join('')}

      ${
        data.workers.length > 0
          ? `<div class="table-wrap">
              <table class="compact-table">
                <thead>
                  <tr><th>${esc(t.colAgent)}</th><th>${esc(t.colState)}</th><th>${esc(t.colLiveness)}</th><th>${esc(t.colDispatch)}</th></tr>
                </thead>
                <tbody>
                  ${data.workers
                    .map(
                      (w) => `<tr>
                        <td><span class="row-inline">${agentInlineIcon(w.agent)}<span>${esc(w.agent)}</span></span></td>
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
        threadStacks.length === 0
          ? `<div class="empty-box">${iconSvg('forum', 'lg')}<p class="title-sm">${esc(t.emptyMessagesTitle)}</p><p class="body-sm body-muted">${esc(t.emptyMessagesDesc)}</p></div>`
          : `<div class="stack-sm">
              <div class="row-between" style="padding:0 2px">
                <span class="label-sm body-muted tabular">${esc(t.notifCenterHeader(filtered.length))}</span>
                ${hasUnread ? `<button type="button" class="link-btn" data-action="mark-all-read">${esc(t.markAllRead)}</button>` : ''}
              </div>
              ${threadStacks
                .map(({ head, extras }) => {
                  const isUnread = !head.read && !state.readMessageIds[head.id]
                  const isLong = head.body.length > 160 || extras.length > 0
                  const isOpen = Boolean(state.expandedMessageIds[head.id])
                  const preview =
                    head.body.length > 160 && !isOpen ? `${head.body.slice(0, 159)}…` : head.body
                  const bundleNote =
                    extras.length > 0 ? t.bundledAlerts(extras.length + 1) : ''

                  return `
                    <div class="notif-stack-wrap">
                      <article class="notif-card">
                        <div class="row-between">
                          <div class="row-inline" style="flex:1">
                            ${msgTypeBadge(head.type)}
                            <span class="label-md truncate">${esc(head.fromLabel)}</span>
                            ${isUnread ? `<span class="status-dot status-dot-primary" title="${esc(t.unreadLabel)}"></span>` : ''}
                          </div>
                          <span class="mono-sm body-muted" style="flex-shrink:0">${esc(formatTimeOnly(head.createdAt))}</span>
                        </div>
                        <div class="notif-indent">
                          <h3 class="title-sm">${esc(head.subject)}</h3>
                          <p class="body-sm body-muted pre-wrap">${esc(preview || t.noBody)}</p>
                          <div class="row-between" style="padding-top:2px">
                            <span class="mono-sm body-muted truncate">→ ${esc(head.toLabel)}${esc(bundleNote)}</span>
                            ${
                              isLong
                                ? `<button type="button" class="icon-btn icon-btn-ghost" style="width:22px;height:22px;color:var(--primary)" title="${esc(isOpen ? t.collapse : t.expandDetails)}" aria-label="${esc(isOpen ? t.collapse : t.expandDetails)}" data-action="toggle-msg" data-msg-id="${esc(head.id)}">${iconSvg(isOpen ? 'unfold_less' : 'unfold_more', 'sm')}</button>`
                                : ''
                            }
                          </div>
                          ${
                            isOpen && extras.length > 0
                              ? `<div class="stack-xs" style="margin-top:4px">${extras
                                  .map(
                                    (ex) =>
                                      `<div class="sub-box" style="padding:4px 6px"><span class="mono-sm body-muted">${esc(formatIsoShort(ex.createdAt))} · ${esc(ex.subject)}</span><p class="body-sm pre-wrap">${esc(ex.body)}</p></div>`
                                  )
                                  .join('')}</div>`
                              : ''
                          }
                        </div>
                      </article>
                      ${extras.length > 0 ? `<div class="notif-stack-tail" aria-hidden="true"></div>` : ''}
                    </div>
                  `
                })
                .join('')}
            </div>`
      }
    </div>
  `
}

function renderReplayTab(state: PanelUiState, t: UiStrings): string {
  const sessions = state.snapshot?.sessions ?? []
  const current = sessions.find((s) => s.id === state.replaySessionId) ?? sessions[0] ?? null

  if (sessions.length === 0) {
    return `<div class="empty-box">${iconSvg('history', 'lg')}<p class="title-sm">${esc(t.emptyReplaySessions)}</p></div>`
  }

  const data = state.replay
  const entries = (data?.entries ?? []).filter((e) => state.replayShowTools || e.kind !== 'tool')

  return `
    <div class="stack-md">
      <div class="stack-xs">
        <div class="inline-form">
          <select class="field-select" aria-label="${esc(t.selectSessionAria)}" data-change="replay-session" ${state.replayLoading ? 'disabled' : ''}>
            ${sessions
              .map(
                (s) =>
                  `<option value="${esc(s.id)}" ${current?.id === s.id ? 'selected' : ''}>${esc(`[${s.repoName}] ${s.title} (${s.agent})`)}</option>`
              )
              .join('')}
          </select>
          <button type="button" class="icon-btn icon-btn-lg" title="${esc(t.refresh)}" aria-label="${esc(t.refresh)}" data-action="refresh-replay" ${state.replayLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
        </div>
        <label class="switch-row">
          <span class="body-sm body-muted">${esc(t.showToolCalls)}</span>
          <input type="checkbox" data-change="replay-tools" ${state.replayShowTools ? 'checked' : ''}>
        </label>
      </div>

      ${
        state.replayLoading && !data
          ? renderSkeleton()
          : !data
            ? `<button type="button" class="btn-labeled" data-action="refresh-replay">${iconSvg('history', 'sm')}<span>${esc(t.loadTranscript)}</span></button>`
            : `<div class="stack-sm">
                ${data.warning ? `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(data.warning)}</span></div></div>` : ''}
                ${data.truncated ? `<p class="body-sm body-muted">${esc(t.replayTruncatedNote)}</p>` : ''}
                ${
                  entries.length === 0
                    ? `<div class="empty-box">${iconSvg('history', 'lg')}<p class="title-sm">${esc(t.emptyReplayEntries)}</p></div>`
                    : entries
                        .map((entry) => {
                          if (entry.kind === 'tool') {
                            return `<div class="tool-row">
                              <div class="row-inline" style="flex:1">
                                <span class="icon-badge icon-badge-sm tone-neutral" title="${esc(t.toolLabel)}">${iconSvg('build', 'sm')}</span>
                                <span class="mono-sm truncate">${esc(entry.text)}</span>
                              </div>
                            </div>`
                          }
                          if (entry.kind === 'terminal') {
                            return `<div class="flat-card">
                              <span class="label-sm body-muted">${esc(t.terminalScreen)}</span>
                              <pre class="code-block"><code>${esc(entry.text)}</code></pre>
                            </div>`
                          }
                          const isUser = entry.role === 'user'
                          return `<div class="flat-card">
                            ${
                              isUser
                                ? `<span class="icon-badge icon-badge-sm tone-secondary" title="${esc(t.roleUser)}">${iconSvg('person', 'sm')}</span>`
                                : agentBadge(data.agent)
                            }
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

function renderCommitGraphSvg(
  index: number,
  total: number,
  isHead: boolean,
  isMerge: boolean,
  hasSideLane: boolean
): string {
  const isFirst = index === 0
  const isLast = index === total - 1
  const mainX = 14
  const sideX = 28
  const cy = 20

  const mainStroke = 'var(--primary)'
  const sideStroke = isHead ? 'var(--success)' : 'var(--warning)'
  const lines: string[] = []

  if (!isFirst) {
    lines.push(`<line x1="${mainX}" y1="0" x2="${mainX}" y2="${cy}" stroke="${mainStroke}" stroke-width="2"/>`)
  }
  if (!isLast) {
    lines.push(`<line x1="${mainX}" y1="${cy}" x2="${mainX}" y2="54" stroke="${mainStroke}" stroke-width="2"/>`)
  }
  if (isMerge && !isLast) {
    lines.push(
      `<path d="M ${mainX} ${cy} C ${mainX} 34, ${sideX} 32, ${sideX} 54" fill="none" stroke="${sideStroke}" stroke-width="2"/>`
    )
  } else if (hasSideLane && !isFirst && !isLast) {
    lines.push(
      `<path d="M ${sideX} 0 C ${sideX} 20, ${mainX} 34, ${mainX} 54" fill="none" stroke="${sideStroke}" stroke-width="2"/>`
    )
  }

  let node: string
  if (isHead) {
    node = `<circle cx="${mainX}" cy="${cy}" r="6.5" fill="var(--success-container)" stroke="var(--success)" stroke-width="1.5"/><circle cx="${mainX}" cy="${cy}" r="3.2" fill="var(--success)"/>`
  } else if (isMerge) {
    node = `<circle cx="${mainX}" cy="${cy}" r="4.5" fill="var(--surface-container-lowest)" stroke="${mainStroke}" stroke-width="2"/>`
  } else {
    node = `<circle cx="${mainX}" cy="${cy}" r="3.8" fill="${mainStroke}" stroke="var(--surface-container-lowest)" stroke-width="1.5"/>`
  }

  return `<svg class="commit-graph-svg" viewBox="0 0 44 54" preserveAspectRatio="xMidYMin slice">${lines.join('')}${node}</svg>`
}

function fileStatusTone(status: string): string {
  if (status === 'A') return 'tone-success'
  if (status === 'D') return 'tone-error'
  if (status === 'M') return 'tone-warning'
  return 'tone-secondary'
}

function renderCommitsTab(state: PanelUiState, t: UiStrings): string {
  const workspaces = state.snapshot?.workspaces ?? []
  const current = workspaces.find((w) => w.path === state.commitsWorkspacePath) ?? workspaces[0] ?? null

  if (workspaces.length === 0) {
    return `<div class="empty-box">${iconSvg('commit', 'lg')}<p class="title-sm">${esc(t.emptyCommitWorkspaces)}</p></div>`
  }

  const data = state.commits

  return `
    <div class="stack-md">
      <div class="stack-xs">
        <div class="inline-form">
          <select class="field-select" aria-label="${esc(t.selectWorkspaceAria)}" data-change="commits-ws" ${state.commitsLoading ? 'disabled' : ''}>
            ${workspaces
              .map((w) => {
                const label = w.repoName !== w.name ? `${w.repoName} / ${w.name}` : w.name
                return `<option value="${esc(w.path)}" ${current?.path === w.path ? 'selected' : ''}>${esc(label)}</option>`
              })
              .join('')}
          </select>
          <button type="button" class="icon-btn icon-btn-lg" title="${esc(t.refreshGraph)}" aria-label="${esc(t.refreshGraph)}" data-action="refresh-commits" ${state.commitsLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
        </div>
        ${
          data
            ? `<div class="row-between tabular">
                <div class="row-inline" style="flex:1">
                  ${
                    data.branch
                      ? `<span class="pill pill-success pill-mono">${iconSvg('commit', 'sm')}<span>${esc(data.branch)}</span></span>`
                      : ''
                  }
                </div>
                <span class="pill pill-neutral">${esc(t.commitsCount(data.commits.length))}</span>
              </div>`
            : ''
        }
      </div>

      ${
        state.commitsLoading && !data
          ? renderSkeleton()
          : !data
            ? `<button type="button" class="btn-labeled" data-action="refresh-commits">${iconSvg('commit', 'sm')}<span>${esc(t.loadRecentCommits)}</span></button>`
            : `<div class="stack-sm">
                ${data.warning ? `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(data.warning)}</span></div></div>` : ''}
                ${
                  data.commits.length === 0
                    ? `<div class="empty-box">${iconSvg('commit', 'lg')}<p class="title-sm">${esc(t.emptyCommits)}</p></div>`
                    : `<div class="list-group-card">
                        <div class="list-group-rows">
                          ${data.commits
                            .map((c, idx) => {
                              const isSelected = state.commitDetail?.hash === c.hash
                              const isHead = idx === 0 || (c.refs ?? []).some((r) => r.startsWith('HEAD'))
                              const isMerge = (c.parents?.length ?? 0) > 1
                              const prevWasMerge = idx > 0 && (data.commits[idx - 1].parents?.length ?? 0) > 1
                              const refBadges = (c.refs ?? [])
                                .slice(0, 2)
                                .map((ref) => {
                                  if (ref.startsWith('HEAD:')) {
                                    return `<span class="pill pill-success pill-mono" style="padding:0 4px">HEAD</span>`
                                  }
                                  if (ref === 'HEAD') {
                                    return `<span class="pill pill-success pill-mono" style="padding:0 4px">HEAD</span>`
                                  }
                                  return `<span class="pill tone-primary pill-mono" style="padding:0 4px">${esc(ref)}</span>`
                                })
                                .join('')

                              return `
                                <div class="commit-row-wrap ${isSelected ? 'selected' : ''}">
                                  <button type="button" class="commit-row-btn" data-action="toggle-commit" data-hash="${esc(c.hash)}" ${state.commitDetailLoading ? 'disabled' : ''}>
                                    <div class="commit-graph-col" aria-hidden="true">
                                      ${renderCommitGraphSvg(idx, data.commits.length, isHead, isMerge, prevWasMerge)}
                                    </div>
                                    <div class="commit-info-col">
                                      <div class="row-between">
                                        <span class="title-sm truncate">${esc(c.subject)}</span>
                                        ${iconSvg(isSelected ? 'expand_less' : 'expand_more', 'sm')}
                                      </div>
                                      <div class="row-wrap">
                                        ${refBadges}
                                        ${c.issues.map((k) => `<span class="pill pill-secondary pill-mono" style="padding:0 4px">${esc(k)}</span>`).join('')}
                                        <span class="mono-sm body-muted ml-auto">${esc(`${c.shortHash} · ${c.author} · ${c.date}`)}</span>
                                      </div>
                                    </div>
                                  </button>
                                  ${
                                    isSelected && state.commitDetail
                                      ? `<div class="commit-detail-pane">
                                          ${state.commitDetail.body ? `<p class="body-sm pre-wrap">${esc(state.commitDetail.body)}</p>` : ''}
                                          ${
                                            state.commitDetail.files.length > 0
                                              ? `<div class="changed-files-box">
                                                  ${state.commitDetail.files
                                                    .map(
                                                      (f) => `<div class="changed-file-row">
                                                        <div class="row-inline" style="flex:1">
                                                          <span class="file-status-tag ${fileStatusTone(f.status)}">${esc(f.status)}</span>
                                                          <span class="mono-sm truncate">${esc(f.path)}</span>
                                                        </div>
                                                        <span class="mono-sm body-muted" style="flex-shrink:0">
                                                          ${f.added !== null && f.added > 0 ? `<span class="text-success">+${f.added}</span>` : ''}
                                                          ${f.deleted !== null && f.deleted > 0 ? `<span class="text-error"> -${f.deleted}</span>` : ''}
                                                        </span>
                                                      </div>`
                                                    )
                                                    .join('')}
                                                </div>`
                                              : state.commitDetail.stat
                                                ? `<pre class="code-block"><code>${esc(state.commitDetail.stat)}</code></pre>`
                                                : ''
                                          }
                                        </div>`
                                      : ''
                                  }
                                </div>
                              `
                            })
                            .join('')}
                        </div>
                      </div>`
                }
              </div>`
      }
    </div>
  `
}

function renderResourcesTab(
  state: PanelUiState,
  now: number,
  locale: Locale,
  t: UiStrings
): string {
  if (state.resourcesLoading && !state.resources) return renderSkeleton()
  const data = state.resources
  if (!data) {
    return `<div class="empty-box">${iconSvg('memory', 'lg')}<p class="title-sm">${esc(t.resourcesNotLoaded)}</p><button type="button" class="btn-labeled" data-action="refresh-resources">${iconSvg('refresh', 'sm')}<span>${esc(t.measure)}</span></button></div>`
  }

  return `
    <div class="stack-md">
      <div class="row-between">
        <div class="row-wrap">
          <span class="pill pill-neutral pill-mono">${esc(t.resAppPill(data.appCpu, data.appMemoryMb))}</span>
          <span class="pill pill-neutral pill-mono">${esc(t.resSessionsPill(data.totalSessionsCpu, data.totalSessionsMemoryMb))}</span>
          <span class="mono-sm body-muted">${esc(formatRelativeTime(data.generatedAt, now, locale))}</span>
        </div>
        <button type="button" class="icon-btn icon-btn-lg" title="${esc(t.refresh)}" aria-label="${esc(t.refresh)}" data-action="refresh-resources" ${state.resourcesLoading ? 'disabled' : ''}>${iconSvg('refresh', 'lg')}</button>
      </div>

      ${data.warning ? `<div class="alert-banner alert-warning"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(data.warning)}</span></div></div>` : ''}

      ${data.alerts
        .map(
          (a) =>
            `<div class="alert-banner ${a.level === 'danger' ? 'alert-danger' : 'alert-warning'} tabular"><div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(`${a.target}: ${a.message}`)}</span></div></div>`
        )
        .join('')}

      <div class="flat-card tabular">
        <h3 class="title-sm">${esc(t.appMemoryBreakdownTitle)}</h3>
        <dl class="kv-grid">
          <div class="kv-cell"><dt class="body-sm body-muted">Main</dt><dd class="mono-sm">${data.appBreakdown.mainMb} MB</dd></div>
          <div class="kv-cell"><dt class="body-sm body-muted">Renderer</dt><dd class="mono-sm">${data.appBreakdown.rendererMb} MB</dd></div>
          <div class="kv-cell"><dt class="body-sm body-muted">Other</dt><dd class="mono-sm">${data.appBreakdown.otherMb} MB</dd></div>
          <div class="kv-cell"><dt class="label-sm">${esc(t.totalLabel)}</dt><dd class="mono-sm" style="font-weight:600">${data.appMemoryMb} MB</dd></div>
        </dl>
      </div>

      ${
        data.worktrees.length === 0
          ? `<div class="empty-box">${iconSvg('memory', 'lg')}<p class="title-sm">${esc(t.emptyResourceWorktrees)}</p></div>`
          : `<div class="stack-sm">${data.worktrees
              .map((wt) => {
                const collapsed = Boolean(state.collapsedResWorktrees[wt.worktreeId])
                return `
                  <div class="section-card">
                    <button type="button" class="section-header-btn ${!collapsed ? 'expanded' : ''}" data-action="toggle-res-wt" data-wt-id="${esc(wt.worktreeId)}">
                      <div class="row-between">
                        <span class="title-sm truncate">${esc(`${wt.repoName} / ${wt.worktreeName}`)}</span>
                        <span class="mono-sm body-muted" style="flex-shrink:0">${esc(t.resWorktreeMeta(wt.cpu, wt.memoryMb, wt.sessions.length))}</span>
                      </div>
                    </button>
                    ${
                      !collapsed
                        ? `<div class="table-wrap-flush">
                            <table class="compact-table">
                              <thead>
                                <tr>
                                  <th>${esc(t.colSession)}</th>
                                  <th>${esc(t.colAgent)}</th>
                                  <th class="text-right">PID</th>
                                  <th class="text-right">CPU%</th>
                                  <th class="text-right">${esc(t.colMemory)}</th>
                                </tr>
                              </thead>
                              <tbody>
                                ${wt.sessions
                                  .map(
                                    (s) => `<tr>
                                      <td>${esc(s.title)}</td>
                                      <td class="body-muted"><span class="row-inline">${agentInlineIcon(s.agent)}<span>${esc(s.agent)}</span></span></td>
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
  const locale = getStateLocale(state)
  const t = getStrings(locale)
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
    (blockedSession ? t.sessionBlockedAlert(blockedSession.repoName, blockedSession.title) : null)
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
      ? renderWorkspacesTab(state, now, locale, t)
      : state.tab === 'issues'
        ? renderIssuesTab(state, t)
        : state.tab === 'messages'
          ? renderMessagesTab(state, now, locale, t)
          : state.tab === 'replay'
            ? renderReplayTab(state, t)
            : state.tab === 'commits'
              ? renderCommitsTab(state, t)
              : renderResourcesTab(state, now, locale, t)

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
            <button type="button" class="icon-btn icon-btn-lg" title="${esc(t.langToggleTitle)}" aria-label="${esc(t.langToggleTitle)}" data-action="toggle-locale">
              <span class="label-sm">${esc(t.langToggleCode)}</span>
            </button>
            <button type="button" class="icon-btn icon-btn-lg ${state.showConfluenceAuth ? 'icon-btn-active' : ''}" title="${esc(data?.confluenceConfigured ? t.confluenceConnectedTitle : t.confluenceSetupTitle)}" aria-label="${esc(t.confluenceSetupAria)}" data-action="toggle-confluence-auth">
              ${iconSvg('menu_book', 'lg')}
            </button>
            <button type="button" class="icon-btn icon-btn-lg" title="${esc(t.refresh)}" aria-label="${esc(t.refresh)}" data-action="refresh-all" ${state.loading ? 'disabled' : ''}>
              ${iconSvg('refresh', 'lg')}
            </button>
          </div>
        </div>

        ${
          state.showConfluenceAuth
            ? `<form class="sub-box stack-xs" data-form="confluence-auth">
                <div class="row-between">
                  <span class="label-sm">${esc(t.confDrawerTitle)}</span>
                  ${data?.confluenceConfigured ? `<span class="pill pill-success">${esc(t.confConnected)}</span>` : `<span class="pill pill-neutral">${esc(t.confNotConnected)}</span>`}
                </div>
                <input type="url" class="field-input" placeholder="${esc(t.confBaseUrlPlaceholder)}" aria-label="${esc(t.confBaseUrlAria)}" data-conf-draft="baseUrl" value="${esc(state.confBaseUrlDraft || data?.confluenceBaseUrl || '')}" ${state.busy ? 'disabled' : ''}>
                <input type="email" class="field-input" placeholder="${esc(t.confEmailPlaceholder)}" aria-label="${esc(t.confEmailAria)}" data-conf-draft="email" value="${esc(state.confEmailDraft)}" ${state.busy ? 'disabled' : ''}>
                <input type="password" class="field-input" placeholder="${esc(t.confTokenPlaceholder)}" aria-label="${esc(t.confTokenAria)}" data-conf-draft="token" value="${esc(state.confTokenDraft)}" ${state.busy ? 'disabled' : ''}>
                <div class="row-between">
                  <button type="submit" class="btn-labeled" ${state.busy ? 'disabled' : ''}>${iconSvg('save', 'sm')}<span>${esc(t.save)}</span></button>
                  ${
                    data?.confluenceConfigured
                      ? `<button type="button" class="btn-labeled" data-action="clear-confluence-auth" ${state.busy ? 'disabled' : ''}>${iconSvg('close', 'sm')}<span>${esc(t.clearCredentials)}</span></button>`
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
                <span class="pill pill-neutral">${esc(t.pillWorkspaces(wsCount))}</span>
                <span class="pill ${activeCount > 0 ? 'pill-success' : 'pill-neutral'}">${esc(t.pillActive(activeCount))}</span>
                <span class="pill pill-neutral">${esc(t.pillIssuesDocs(issueCount))}</span>
                ${unreadCount > 0 ? `<span class="pill pill-secondary">${esc(t.pillUnread(unreadCount))}</span>` : ''}
                ${unassignedCount > 0 ? `<span class="pill pill-warning">${esc(t.pillUnlinked(unassignedCount))}</span>` : ''}
              </div>`
            : ''
        }

        ${
          showAlert
            ? `<div role="alert" class="alert-banner ${alertTone}">
                <div class="alert-body">${iconSvg('warning', 'md')}<span>${esc(alertText)}</span></div>
                <button type="button" class="icon-btn icon-btn-ghost" title="${esc(t.dismissAlert)}" aria-label="${esc(t.dismissAlert)}" data-action="dismiss-alert" data-alert-key="${esc(alertText)}">${iconSvg('close', 'sm')}</button>
              </div>`
            : ''
        }

        <div class="filter-stack">
          <label class="search-wrap">
            ${iconSvg('search', 'md')}
            <input type="search" class="field-input field-input-search" placeholder="${esc(t.searchGlobalPlaceholder)}" aria-label="${esc(t.searchAria)}" data-input="global-query" value="${esc(state.query)}">
          </label>
          <div class="filter-grid">
            <select class="field-select" aria-label="${esc(t.stateFilterAria)}" data-change="state-filter">
              <option value="all" ${state.stateFilter === 'all' ? 'selected' : ''}>${esc(t.stateFilterAll)}</option>
              <option value="active" ${state.stateFilter === 'active' ? 'selected' : ''}>${esc(t.stateFilterActive)}</option>
              <option value="linked" ${state.stateFilter === 'linked' ? 'selected' : ''}>${esc(t.stateFilterLinked)}</option>
              <option value="unassigned" ${state.stateFilter === 'unassigned' ? 'selected' : ''}>${esc(t.stateFilterUnlinked)}</option>
            </select>
            <select class="field-select" aria-label="${esc(t.repoFilterAria)}" data-change="repo-filter">
              <option value="__all__" ${state.repoFilter === '__all__' ? 'selected' : ''}>${esc(t.repoFilterAll)}</option>
              ${repoNames
                .map((r) => `<option value="${esc(r)}" ${state.repoFilter === r ? 'selected' : ''}>${esc(r)}</option>`)
                .join('')}
            </select>
          </div>
          ${
            state.tab === 'workspaces'
              ? `<label class="switch-row">
                  <span class="body-sm body-muted">${esc(t.onlyWorkspacesWithSessions)}</span>
                  <input type="checkbox" data-change="hide-empty-ws" ${state.hideEmptyWorkspaces ? 'checked' : ''}>
                </label>`
              : ''
          }
        </div>
      </div>

      <nav class="tab-bar" role="tablist" aria-label="${esc(t.tabsAria)}">
        ${tabBtn('workspaces', 'folder_open', t.tabWorkspaces(wsCount), wsCount)}
        ${tabBtn('issues', 'task_alt', t.tabIssues(issueCount), issueCount)}
        ${tabBtn('messages', 'forum', t.tabMessages)}
        ${tabBtn('replay', 'history', t.tabReplay)}
        ${tabBtn('commits', 'commit', t.tabCommits)}
        ${tabBtn('resources', 'memory', t.tabResources)}
      </nav>

      <div class="tab-scroll" id="tab-scroll">
        ${tabBody}
      </div>
    </div>
  `
}
