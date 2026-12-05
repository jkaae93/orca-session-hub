import { assert, test } from 'orca/testing'
import { renderPanelHtml, type PanelUiState } from './panel-render'
import type { DashboardSnapshot } from './protocol'

const sampleSnapshot: DashboardSnapshot = {
  generatedAt: 1_700_000_000_000,
  unassignedCount: 1,
  quickLaunchAgents: [
    { id: 'claude', name: 'Claude' },
    { id: 'codex', name: 'Codex' }
  ],
  confluenceConfigured: true,
  confluenceBaseUrl: 'https://example.atlassian.net/wiki',
  warnings: [],
  workspaces: [
    {
      id: 'ws-1',
      selector: 'identity:ws-1',
      kind: 'worktree',
      repoName: 'acme-app',
      name: 'main',
      path: '/repo/acme-app',
      branch: 'feat/ENG-142',
      workspaceStatus: 'in-progress',
      comment: '인증 리프레시 구현 중',
      isActive: true,
      isPinned: true,
      unread: true,
      liveTerminalCount: 1,
      lastActivityAt: 1_700_000_000_000,
      linkedIssues: [
        {
          id: 'conf:987654321',
          kind: 'confluence',
          key: 'CONF-987654321',
          repo: null,
          title: '인증 아키텍처 설계서',
          status: 'ENG 문서',
          statusCategory: 'done',
          assignee: 'Alex Kim',
          url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/987654321',
          source: 'linked'
        }
      ],
      sessions: [
        {
          id: 'orca_session_id:s1',
          orcaSessionId: 's1',
          terminalId: 'term_1',
          paneKey: 'p1:l1',
          kind: 'terminal',
          agent: 'claude',
          title: 'ENG-142 토큰 리프레시 구현',
          state: 'working',
          updatedAt: 1_700_000_000_000,
          workspaceId: 'ws-1',
          workspaceName: 'main',
          repoName: 'acme-app',
          workspacePath: '/repo/acme-app',
          branch: 'feat/ENG-142',
          lastMessage: '테스트 <script>alert(1)</script> 통과',
          issues: [
            {
              id: 'jira:ENG-142',
              kind: 'jira',
              key: 'ENG-142',
              repo: null,
              title: 'OAuth2 리프레시 토큰 만료 처리 개선',
              status: '진행 중',
              statusCategory: 'in-progress',
              assignee: 'Alex Kim',
              url: 'https://example.atlassian.net/browse/ENG-142',
              source: 'session'
            }
          ]
        }
      ]
    }
  ],
  sessions: [
    {
      id: 'orca_session_id:s1',
      orcaSessionId: 's1',
      terminalId: 'term_1',
      paneKey: 'p1:l1',
      kind: 'terminal',
      agent: 'claude',
      title: 'ENG-142 토큰 리프레시 구현',
      state: 'working',
      updatedAt: 1_700_000_000_000,
      workspaceId: 'ws-1',
      workspaceName: 'main',
      repoName: 'acme-app',
      workspacePath: '/repo/acme-app',
      branch: 'feat/ENG-142',
      lastMessage: '테스트 <script>alert(1)</script> 통과',
      issues: [
        {
          id: 'jira:ENG-142',
          kind: 'jira',
          key: 'ENG-142',
          repo: null,
          title: 'OAuth2 리프레시 토큰 만료 처리 개선',
          status: '진행 중',
          statusCategory: 'in-progress',
          assignee: 'Alex Kim',
          url: 'https://example.atlassian.net/browse/ENG-142',
          source: 'session'
        }
      ]
    }
  ],
  issueGroups: [
    {
      issue: {
        id: 'jira:ENG-142',
        kind: 'jira',
        key: 'ENG-142',
        repo: null,
        title: 'OAuth2 리프레시 토큰 만료 처리 개선',
        status: '진행 중',
        statusCategory: 'in-progress',
        assignee: 'Alex Kim',
        url: 'https://example.atlassian.net/browse/ENG-142',
        source: 'session'
      },
      sessions: [
        {
          id: 'orca_session_id:s1',
          orcaSessionId: 's1',
          terminalId: 'term_1',
          paneKey: 'p1:l1',
          kind: 'terminal',
          agent: 'claude',
          title: 'ENG-142 토큰 리프레시 구현',
          state: 'working',
          updatedAt: 1_700_000_000_000,
          workspaceId: 'ws-1',
          workspaceName: 'main',
          repoName: 'acme-app',
          workspacePath: '/repo/acme-app',
          branch: 'feat/ENG-142',
          lastMessage: null,
          issues: []
        }
      ]
    }
  ]
}

function baseState(overrides?: Partial<PanelUiState>): PanelUiState {
  return {
    tab: 'workspaces',
    snapshot: sampleSnapshot,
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
    collapsedResWorktrees: {},
    ...overrides
  }
}

test('워크스페이스 탭이 Stitch 레이아웃, Confluence 참조, 이스케이프된 세션을 렌더링한다', () => {
  const html = renderPanelHtml(baseState({ showConfluenceAuth: true }), 1_700_000_120_000)
  assert.ok(html.includes('Session &amp; Issue Dashboard'))
  assert.ok(html.includes('acme-app / main'))
  assert.ok(html.includes('ENG-142'))
  assert.ok(html.includes('CONF-987654321'))
  assert.ok(html.includes('인증 아키텍처 설계서'))
  assert.ok(html.includes('Confluence 연동'))
  assert.ok(html.includes('2분 전'))
  assert.ok(!html.includes('<script>alert(1)</script>'))
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'))
})

test('이슈별·메시지·다시보기·커밋·자원 탭을 모두 오류 없이 렌더링한다', () => {
  const tabs = ['issues', 'messages', 'replay', 'commits', 'resources'] as const
  for (const tab of tabs) {
    const html = renderPanelHtml(
      baseState({
        tab,
        inbox: {
          generatedAt: 1_700_000_000_000,
          messages: [
            {
              id: 'm1',
              runId: 'r1',
              fromHandle: 't1',
              fromLabel: 'coordinator (docs)',
              toHandle: 's1',
              toLabel: 'worker (docs)',
              subject: '정합성 확인',
              body: '확인 완료했습니다.',
              type: 'status',
              threadId: null,
              read: false,
              createdAt: '2026-12-05T04:00:00Z'
            }
          ],
          workers: [],
          warnings: []
        },
        replay: {
          sessionId: 's1',
          title: 'ENG-142',
          kind: 'chat',
          agent: 'claude',
          entries: [{ kind: 'message', role: 'user', text: '상태 알려줘' }],
          truncated: false
        },
        commits: {
          workspacePath: '/repo/acme-app',
          workspaceLabel: 'acme-app / main',
          branch: 'main',
          commits: [
            {
              hash: 'abcdef123',
              shortHash: 'abcdef1',
              author: 'dev',
              date: '2026-12-05',
              subject: 'fix: ENG-142',
              issues: ['ENG-142']
            }
          ]
        },
        resources: {
          generatedAt: 1_700_000_000_000,
          appCpu: 2.1,
          appMemoryMb: 512,
          appBreakdown: { mainMb: 200, rendererMb: 212, otherMb: 100 },
          totalSessionsCpu: 15,
          totalSessionsMemoryMb: 600,
          cpuAlertThresholdPct: 100,
          sessionMemoryAlertMb: 1024,
          worktrees: [],
          alerts: []
        }
      })
    )
    assert.ok(html.includes('app-shell'))
  }
})
