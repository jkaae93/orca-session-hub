import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { collectDashboard, type CollectorConfig } from './collectors'
import { loadCommits, loadInbox, loadReplay, loadResources } from './features'
import {
  extractIssuesFromText,
  parseGithubRepoFromRemoteUrl,
  parseManualIssueInput,
  parsePrefixList
} from './matcher'
import * as main from './worker'

test('Jira, GitHub, Confluence, Notion, Google Docs, 사용자 정의 문서 ID를 정확히 추출한다', () => {
  const text = [
    'ENG-142·ENG-156 일정 검토',
    '제외 대상: UTF-8, API-90, SCR-12',
    '문서 ID: RFC-042, C-16',
    'Confluence: https://example.atlassian.net/wiki/spaces/ENG/pages/464617562/Auth+Design+Spec',
    'Notion: https://www.notion.so/acme/Architecture-Notes-0123456789abcdef0123456789abcdef',
    'GDoc: https://docs.google.com/document/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit',
    'PR: https://github.com/acme/app/pull/42',
    '연관: acme/backend#108, closes #7'
  ].join('\n')

  const found = extractIssuesFromText(text, {
    source: 'session',
    defaultRepo: 'acme/app',
    allowedJiraProjects: null,
    ignoredPrefixes: parsePrefixList('API, SCR'),
    docIdPrefixes: parsePrefixList('RFC, C')
  })

  const byId = new Map(found.map((i) => [i.id, i]))
  assert.equal(byId.get('jira:ENG-142')?.kind, 'jira')
  assert.equal(byId.get('jira:ENG-156')?.kind, 'jira')
  assert.equal(byId.get('conf:464617562')?.kind, 'confluence')
  assert.equal(byId.get('conf:464617562')?.inferredTitle, 'Auth Design Spec')
  assert.equal(byId.get('doc:RFC-042')?.kind, 'doc')
  assert.equal(byId.get('doc:C-16')?.kind, 'doc')
  assert.equal(byId.get('gh:acme/app#42')?.kind, 'github-pr')
  assert.equal(byId.get('gh:acme/backend#108')?.kind, 'github-issue')
  assert.equal(byId.get('gh:acme/app#7')?.kind, 'github-issue')
  assert.ok(found.some((i) => i.id.startsWith('doc:notion:')))
  assert.ok(found.some((i) => i.id.startsWith('doc:gdoc:')))
  assert.ok(!found.some((i) => i.key.startsWith('UTF-') || i.key.startsWith('API-') || i.key.startsWith('SCR-')))
})

test('Jira 프로젝트 필터가 설정되면 지정한 프로젝트 키만 추출한다', () => {
  const allowed = parsePrefixList('ENG, OPS')
  const found = extractIssuesFromText('ENG-100 OTHER-200 OPS-3', {
    source: 'session',
    allowedJiraProjects: allowed
  })
  assert.deepEqual(
    found.map((i) => i.key),
    ['ENG-100', 'OPS-3']
  )
})

test('수동 이슈·Confluence·일반 문서 URL 입력과 GitHub 원격 URL 파싱을 지원한다', () => {
  assert.equal(parseManualIssueInput('eng-142')?.id, 'jira:ENG-142')
  assert.equal(parseManualIssueInput('acme/app#19')?.id, 'gh:acme/app#19')
  assert.equal(parseManualIssueInput('#25', 'acme/app')?.id, 'gh:acme/app#25')
  assert.equal(
    parseManualIssueInput('CONF-123456', { confluenceBaseUrl: 'https://example.atlassian.net/wiki' })?.url,
    'https://example.atlassian.net/wiki/pages/viewpage.action?pageId=123456'
  )
  assert.equal(
    parseManualIssueInput('https://docs.example.com/specs/auth-v2')?.kind,
    'doc'
  )
  assert.equal(parseManualIssueInput(''), null)

  assert.equal(
    parseGithubRepoFromRemoteUrl('git@github.com:acme/mobile-app.git'),
    'acme/mobile-app'
  )
  assert.equal(
    parseGithubRepoFromRemoteUrl('https://github.com/acme/demo.git'),
    'acme/demo'
  )
})

test('CLI 보강, Jira/GitHub/Confluence 조회, 동적 에이전트 감지와 캐시가 동작한다', async () => {
  const config: CollectorConfig = {
    jiraProjectKeys: '',
    ignoredKeyPrefixes: '',
    docIdPrefixes: '',
    jiraSiteId: 'site-1',
    enableJiraLookup: true,
    enableGithubLookup: true,
    enableConfluenceLookup: true,
    confluenceBaseUrl: 'https://example.atlassian.net/wiki',
    quickLaunchAgents: '',
    enableCliEnrichment: true,
    includeDoneSessions: true,
    cacheTtlMs: 60_000
  }

  let jiraCalls = 0
  let confCalls = 0
  const fakeExec = async (cmd: string, args: string[]): Promise<string> => {
    if (args[0] === 'agent' && args[1] === 'installed') {
      return JSON.stringify({
        ok: true,
        result: {
          agents: [
            { id: 'claude', name: 'Claude' },
            { id: 'codex', name: 'Codex' },
            { id: 'cursor', name: 'Cursor' }
          ]
        }
      })
    }
    if (args[0] === 'repo') {
      return JSON.stringify({
        ok: true,
        result: {
          repos: [
            {
              id: 'repo-1',
              path: '/repo/app',
              displayName: 'acme-app',
              gitRemoteIdentity: { canonicalKey: 'github.com/acme/app' }
            }
          ]
        }
      })
    }
    if (args[0] === 'worktree') {
      return JSON.stringify({
        ok: true,
        result: {
          worktrees: [
            {
              worktreeId: 'ws-app',
              repoId: 'repo-1',
              repo: 'acme-app',
              path: '/repo/app',
              branch: 'feat/ENG-142-auth',
              linkedPR: 77,
              linkedItems: ['https://example.atlassian.net/wiki/spaces/ENG/pages/464617562'],
              agents: []
            }
          ]
        }
      })
    }
    if (args[0] === 'agent') {
      return JSON.stringify({ ok: true, result: { agents: [] } })
    }
    if (args[0] === 'jira' && args[1] === 'issue' && args[2] === 'ENG-142') {
      jiraCalls += 1
      assert.ok(args.includes('--site') && args.includes('site-1'))
      return JSON.stringify({
        ok: true,
        result: {
          key: 'ENG-142',
          title: '인증 리프레시 구현',
          url: 'https://example.atlassian.net/browse/ENG-142',
          status: { name: '진행 중', categoryKey: 'indeterminate' },
          assignee: { displayName: 'Alex Kim' }
        }
      })
    }
    if (cmd === 'gh' && args[0] === 'pr') {
      return JSON.stringify({
        number: 77,
        title: 'feat: auth refresh guard',
        state: 'OPEN',
        isDraft: false,
        url: 'https://github.com/acme/app/pull/77',
        assignees: [{ login: 'alex' }]
      })
    }
    return '{}'
  }

  const fakeFetch = (async () => {
    confCalls += 1
    return {
      ok: true,
      json: async () => ({
        title: '인증 설계 문서',
        status: 'current',
        space: { key: 'ENG', name: 'Engineering' },
        version: { by: { displayName: 'Alex Kim' } },
        _links: {
          base: 'https://example.atlassian.net/wiki',
          webui: '/spaces/ENG/pages/464617562'
        }
      })
    }
  }) as unknown as typeof fetch

  const fakeOrca = {
    host: {
      call: (method: string, params?: unknown) => {
        if (method === 'workspace.list') {
          return Promise.resolve({
            workspaces: [
              {
                id: 'ws-app',
                kind: 'worktree',
                name: 'feat/ENG-142',
                project: 'acme-app',
                path: '/repo/app',
                branch: 'feat/ENG-142-auth',
                hostId: 'local'
              }
            ]
          })
        }
        if (method === 'agents.list' && (params as { workspaceId?: string })?.workspaceId === 'ws-app') {
          return Promise.resolve({
            agents: [
              {
                terminalId: 'term_1',
                title: 'ENG-142 인증 리프레시 구현',
                agent: 'claude',
                state: 'working',
                stateStartedAt: 1000,
                sessionId: 'sess-1'
              },
              {
                terminalId: 'term_2',
                title: '일반 로그 확인',
                agent: 'codex',
                state: 'done',
                stateStartedAt: 900,
                sessionId: 'sess-2'
              }
            ]
          })
        }
        return Promise.resolve({})
      }
    }
  } as never

  const confluenceAuth = {
    baseUrl: 'https://example.atlassian.net/wiki',
    email: 'dev@example.com',
    apiToken: 'fake-token'
  }

  const first = await collectDashboard(fakeOrca, config, {}, {}, {
    exec: fakeExec,
    orcaBin: 'orca',
    confluenceAuth,
    fetcher: fakeFetch
  })
  assert.equal(first.snapshot.sessions.length, 2)
  assert.equal(first.snapshot.quickLaunchAgents.length, 3)
  assert.equal(first.snapshot.confluenceConfigured, true)
  assert.equal(jiraCalls, 1)
  assert.equal(confCalls, 1)

  const wsLinkedConf = first.snapshot.workspaces[0].linkedIssues.find((i) => i.kind === 'confluence')
  assert.equal(wsLinkedConf?.title, '인증 설계 문서')

  const working = first.snapshot.sessions.find((s) => s.terminalId === 'term_1')!
  assert.equal(working.issues[0].key, 'ENG-142')
  assert.equal(working.issues[0].title, '인증 리프레시 구현')

  const sharedFallback = first.snapshot.sessions.find((s) => s.terminalId === 'term_2')!
  assert.ok(sharedFallback.issues.some((i) => i.key === 'acme/app#77' && i.source === 'workspace'))

  // Cache hit should avoid duplicate Jira & Confluence calls
  await collectDashboard(fakeOrca, config, {}, first.nextCache, {
    exec: fakeExec,
    orcaBin: 'orca',
    confluenceAuth,
    fetcher: fakeFetch
  })
  assert.equal(jiraCalls, 1)
  assert.equal(confCalls, 1)
})

test('수동 이슈 고정과 해제 및 세션 이동 요청을 처리한다', async () => {
  const host = mockHost({
    settings: {
      enableCliEnrichment: false,
      enableJiraLookup: false,
      enableGithubLookup: false,
      enableConfluenceLookup: false
    },
    results: {
      'workspace.list': {
        workspaces: [
          {
            id: 'ws-docs',
            kind: 'worktree',
            name: 'main',
            project: 'docs',
            path: '/repo/docs',
            branch: 'main',
            hostId: 'local'
          }
        ],
        truncated: false
      },
      'agents.list': {
        agents: [
          {
            terminalId: 'term_docs',
            title: 'coordinator',
            agent: 'claude',
            state: 'working',
            stateStartedAt: 2000,
            sessionId: 'sess-docs'
          }
        ]
      },
      'terminal.focus': { focused: true }
    }
  })

  const worker = await mountWorker(main, { host })
  const initial = await worker.request('dashboard.load', { refresh: true })
  assert.equal(initial.sessions.length, 1)
  assert.equal(initial.sessions[0].issues.length, 0)

  const sid = initial.sessions[0].id
  const pinned = await worker.request('session.pinIssue', { sessionId: sid, rawKey: 'ENG-999' })
  assert.equal(pinned.sessions[0].issues.length, 1)
  assert.equal(pinned.sessions[0].issues[0].key, 'ENG-999')
  assert.equal(pinned.sessions[0].issues[0].source, 'manual')
  assert.equal(pinned.issueGroups.length, 1)

  const unpinned = await worker.request('session.unpinIssue', {
    sessionId: sid,
    issueId: 'jira:ENG-999'
  })
  assert.equal(unpinned.sessions[0].issues.length, 0)

  const focus = await worker.request('session.focus', {
    workspaceId: 'ws-docs',
    terminalId: 'term_docs'
  })
  assert.equal(focus.ok, true)

  assert.equal(initial.workspaces.length, 1)
  assert.equal(initial.workspaces[0].repoName, 'docs')
  assert.equal(initial.workspaces[0].sessions.length, 1)

  await worker.deactivate()
})

test('다시보기, 메시지함, 커밋, 자원 관측 수집기가 사용자 임계치와 응답을 정확히 처리한다', async () => {
  const replay = await loadReplay(
    { orcaSessionId: 'abc-123', title: '샘플 세션' },
    {
      orcaBin: 'orca',
      exec: async () =>
        JSON.stringify({
          ok: true,
          result: {
            orcaSessionId: 'abc-123',
            kind: 'chat',
            agent: 'codex',
            entries: [
              { kind: 'message', role: 'user', text: '질문입니다' },
              { kind: 'tool', name: 'shell', state: 'completed' },
              { kind: 'message', role: 'assistant', text: '답변입니다' }
            ]
          }
        })
    }
  )
  assert.equal(replay.entries.length, 3)
  assert.equal(replay.entries[1].kind, 'tool')

  const inbox = await loadInbox(null, 10, {
    orcaBin: 'orca',
    exec: async (_cmd, args) => {
      if (args[1] === 'inbox') {
        return JSON.stringify({
          ok: true,
          result: {
            messages: [
              {
                id: 'msg_1',
                run_id: 'run_1',
                from_handle: 'term_11111111',
                to_handle: 'orca_session_id:22222222',
                subject: '확인 요청',
                body: '진행 상태 공유드립니다',
                type: 'question',
                read: 0,
                created_at: '2026-12-05T04:00:00Z'
              }
            ]
          }
        })
      }
      return JSON.stringify({ ok: true, result: { workers: [] } })
    }
  })
  assert.equal(inbox.messages.length, 1)
  assert.equal(inbox.messages[0].read, false)

  const commits = await loadCommits(
    { workspacePath: '/tmp/repo', workspaceLabel: 'demo', docIdPrefixes: 'RFC' },
    {
      exec: async (_cmd, args) => {
        if (args[0] === 'rev-parse') return 'main\n'
        return 'abcdef1234567890\x1fabcdef1\x1fdev\x1f2026-12-05\x1ffix: ENG-142 RFC-12 배치 업로드\n'
      }
    }
  )
  assert.equal(commits.branch, 'main')
  assert.equal(commits.commits.length, 1)
  assert.deepEqual(commits.commits[0].issues, ['RFC-12', 'ENG-142'])

  const res = await loadResources(null, {
    orcaBin: 'orca',
    thresholds: { cpuAlertThresholdPct: 80, sessionMemoryAlertMb: 512, appMemoryAlertMb: 2048 },
    exec: async () =>
      JSON.stringify({
        ok: true,
        result: {
          app: {
            cpu: 2.5,
            memory: 1024 * 1024 * 500,
            main: { memory: 1024 * 1024 * 200 },
            renderer: { memory: 1024 * 1024 * 200 },
            other: { memory: 1024 * 1024 * 100 }
          },
          worktrees: [
            {
              worktreeId: 'wt-1',
              repoName: 'acme-app',
              worktreeName: 'main',
              cpu: 90,
              memory: 1024 * 1024 * 600,
              sessions: [
                {
                  paneKey: 'p1:l1',
                  pid: 9999,
                  cpu: 90,
                  memory: 1024 * 1024 * 600
                }
              ]
            }
          ]
        }
      })
  })
  assert.equal(res.appMemoryMb, 500)
  assert.equal(res.cpuAlertThresholdPct, 80)
  assert.equal(res.sessionMemoryAlertMb, 512)
  assert.equal(res.alerts.length, 2)
})

test('settings.setLanguage 요청이 영어와 한국어 로케일을 즉시 전환한다', async () => {
  const host = mockHost({
    settings: {
      language: 'en',
      enableCliEnrichment: false,
      enableJiraLookup: false,
      enableGithubLookup: false,
      enableConfluenceLookup: false
    },
    host: {
      'workspace.list': { workspaces: [] },
      'agents.list': { agents: [] }
    }
  })
  const worker = await mountWorker(main, { host })

  try {
    const enSnap = await worker.request('dashboard.load', { refresh: true })
    assert.equal(enSnap.locale, 'en')

    const koSnap = await worker.request('settings.setLanguage', { language: 'ko' })
    assert.equal(koSnap.locale, 'ko')

    const backToEn = await worker.request('settings.setLanguage', { language: 'en' })
    assert.equal(backToEn.locale, 'en')
  } finally {
    await worker.deactivate()
  }
})
