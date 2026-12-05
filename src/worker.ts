// Standalone Orca worker: aggregates sessions across workspaces and tracks Jira/GitHub/Confluence/Doc items.
import type { OrcaWorkerApi } from 'orca/worker'
import {
  collectDashboard,
  defaultExec,
  resolveOrcaBinary,
  type CachedIssueMeta,
  type CollectorConfig,
  type ConfluenceAuth,
  type ManualPinsMap
} from './collectors'
import {
  loadCommitDetail,
  loadCommits,
  loadInbox,
  loadReplay,
  loadResources,
  type ResourceThresholds
} from './features'
import { parseManualIssueInput, parsePrefixList } from './matcher'
import type { ActionResult, DashboardSnapshot } from './protocol'

const SNAPSHOT_KEY = 'session_issue_snapshot_v3'
const CACHE_KEY = 'issue_meta_cache_v3'
const PINS_KEY = 'manual_issue_pins_v2'
const SECRET_CONF_EMAIL = 'confluence_email'
const SECRET_CONF_TOKEN = 'confluence_api_token'
const SNAPSHOT_TTL_MS = 10_000
const DEBOUNCE_MS = 1_500

interface WorkerSettings extends CollectorConfig, ResourceThresholds {}

async function readConfig(orca: OrcaWorkerApi): Promise<WorkerSettings> {
  const settings = await orca.settings.get()
  const ttlSec = Number(settings.cacheTtlSeconds ?? 180)
  const cpuWarn = Number(settings.cpuAlertThresholdPct ?? 100)
  const memWarn = Number(settings.sessionMemoryAlertMb ?? 1024)
  const appMemWarn = Number(settings.appMemoryAlertMb ?? 3072)
  return {
    jiraProjectKeys: String(settings.jiraProjectKeys ?? ''),
    ignoredKeyPrefixes: String(settings.ignoredKeyPrefixes ?? ''),
    docIdPrefixes: String(settings.docIdPrefixes ?? ''),
    jiraSiteId: String(settings.jiraSiteId ?? ''),
    enableJiraLookup: settings.enableJiraLookup !== false,
    enableGithubLookup: settings.enableGithubLookup !== false,
    enableConfluenceLookup: settings.enableConfluenceLookup !== false,
    confluenceBaseUrl: String(settings.confluenceBaseUrl ?? ''),
    quickLaunchAgents: String(settings.quickLaunchAgents ?? ''),
    enableCliEnrichment: settings.enableCliEnrichment !== false,
    includeDoneSessions: settings.includeDoneSessions !== false,
    cacheTtlMs: Math.max(15, Number.isFinite(ttlSec) ? ttlSec : 180) * 1000,
    cpuAlertThresholdPct: Math.max(20, Number.isFinite(cpuWarn) ? cpuWarn : 100),
    sessionMemoryAlertMb: Math.max(128, Number.isFinite(memWarn) ? memWarn : 1024),
    appMemoryAlertMb: Math.max(512, Number.isFinite(appMemWarn) ? appMemWarn : 3072)
  }
}

async function readConfluenceAuth(orca: OrcaWorkerApi, baseUrl: string): Promise<ConfluenceAuth> {
  let email: string | null = null
  let apiToken: string | null = null
  try {
    email = await orca.secrets.get(SECRET_CONF_EMAIL)
    apiToken = await orca.secrets.get(SECRET_CONF_TOKEN)
  } catch {
    // Secrets may be unavailable in test environments without an OS keyring.
  }
  return {
    baseUrl,
    email: email || process.env.CONFLUENCE_EMAIL || process.env.ATLASSIAN_EMAIL || null,
    apiToken: apiToken || process.env.CONFLUENCE_API_TOKEN || process.env.ATLASSIAN_API_TOKEN || null
  }
}

async function readPins(orca: OrcaWorkerApi): Promise<ManualPinsMap> {
  const raw = (await orca.storage.get(PINS_KEY)) as ManualPinsMap | null
  return raw && typeof raw === 'object' ? raw : {}
}

async function readIssueCache(orca: OrcaWorkerApi): Promise<Record<string, CachedIssueMeta>> {
  const raw = (await orca.storage.get(CACHE_KEY)) as Record<string, CachedIssueMeta> | null
  return raw && typeof raw === 'object' ? raw : {}
}

async function updateStatusBar(orca: OrcaWorkerApi, snapshot: DashboardSnapshot): Promise<void> {
  if (!orca.host.has('statusBar.update')) return
  const activeCount = snapshot.sessions.filter(
    (s) => s.state === 'working' || s.state === 'waiting' || s.state === 'blocked'
  ).length
  const issueCount = snapshot.issueGroups.length
  const tone = snapshot.sessions.some((s) => s.state === 'blocked')
    ? 'danger'
    : activeCount > 0
      ? 'accent'
      : 'neutral'
  try {
    await orca.host.call('statusBar.update', {
      id: 'summary',
      text: `세션 ${activeCount}/${snapshot.sessions.length} · 항목 ${issueCount}`,
      tone,
      tooltip: `활성 세션 ${activeCount}개, 전체 ${snapshot.sessions.length}개, 추적 이슈·문서 ${issueCount}개`
    })
  } catch {
    // Status bar is desktop-only and optional in test harnesses.
  }
}

export default function activate(orca: OrcaWorkerApi): () => void {
  let inflight: Promise<DashboardSnapshot> | null = null
  let debounceTimer: ReturnType<typeof setTimeout> | null = null

  async function refreshSnapshot(force: boolean): Promise<DashboardSnapshot> {
    if (!force) {
      const cached = (await orca.storage.get(SNAPSHOT_KEY)) as DashboardSnapshot | null
      if (cached && Date.now() - cached.generatedAt < SNAPSHOT_TTL_MS) {
        return cached
      }
    }
    if (inflight) return inflight

    inflight = (async () => {
      const [config, pins, issueCache] = await Promise.all([
        readConfig(orca),
        readPins(orca),
        readIssueCache(orca)
      ])
      const confluenceAuth = await readConfluenceAuth(orca, config.confluenceBaseUrl)
      const { snapshot, nextCache } = await collectDashboard(orca, config, pins, issueCache, {
        confluenceAuth
      })
      await Promise.all([
        orca.storage.set(SNAPSHOT_KEY, snapshot as never),
        orca.storage.set(CACHE_KEY, nextCache as never)
      ])
      orca.panels.post('dashboard.changed', snapshot)
      await updateStatusBar(orca, snapshot)
      return snapshot
    })()

    try {
      return await inflight
    } finally {
      inflight = null
    }
  }

  function scheduleRefresh(): void {
    if (debounceTimer) clearTimeout(debounceTimer)
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      void refreshSnapshot(true).catch((e) => orca.log(`refresh failed: ${(e as Error).message}`))
    }, DEBOUNCE_MS)
  }

  orca.panels.handle('dashboard.load', async ({ refresh }) => {
    return refreshSnapshot(Boolean(refresh))
  })

  orca.panels.handle(
    'session.focus',
    async ({ workspaceId, workspacePath, terminalId, kind }): Promise<ActionResult> => {
      const errors: string[] = []

      if (terminalId && orca.host.has('terminal.focus')) {
        try {
          const res = (await orca.host.call('terminal.focus', { terminalId })) as { focused?: boolean }
          if (res.focused) return { ok: true, mode: 'terminal' }
          errors.push('terminal.focus returned focused=false')
        } catch (e) {
          errors.push(`terminal.focus: ${(e as Error).message}`)
        }
      }

      if (terminalId) {
        try {
          const out = await defaultExec(resolveOrcaBinary(), [
            'terminal',
            'switch',
            '--terminal',
            terminalId,
            '--json'
          ])
          const parsed = JSON.parse(out) as { ok?: boolean; result?: { navigated?: boolean } }
          if (parsed.ok && parsed.result?.navigated !== false) {
            return { ok: true, mode: 'terminal' }
          }
        } catch (e) {
          errors.push(`terminal switch: ${(e as Error).message}`)
        }
      }

      let alreadyInTargetWorkspace = false
      if (workspaceId && orca.host.has('workspace.readContext')) {
        try {
          const ctx = (await orca.host.call('workspace.readContext')) as {
            workspaceId?: string
          } | null
          if (ctx?.workspaceId && ctx.workspaceId === workspaceId) {
            alreadyInTargetWorkspace = true
          }
        } catch {
          // Ignore context read errors.
        }
      }

      if (workspaceId && orca.host.has('workspace.open')) {
        try {
          await orca.host.call('workspace.open', { workspaceId })
          if (kind === 'chat' || !terminalId) {
            return {
              ok: true,
              mode: 'workspace',
              detail: alreadyInTargetWorkspace
                ? '이미 해당 워크스페이스에 있습니다. 채팅 탭 개별 포커스는 Orca API에서 아직 지원되지 않아 상단 탭에서 직접 선택해 주세요.'
                : '해당 워크스페이스로 이동했습니다. 채팅 탭은 워크스페이스 상단 탭에서 선택해 주세요.'
            }
          }
          return {
            ok: true,
            mode: 'workspace',
            detail: '터미널 패널이 닫혀 있거나 분리되어 워크스페이스로만 이동했습니다.'
          }
        } catch (e) {
          errors.push(`workspace.open: ${(e as Error).message}`)
        }
      }

      if (workspacePath) {
        try {
          await defaultExec(resolveOrcaBinary(), [
            'worktree',
            'activate',
            '--worktree',
            `path:${workspacePath}`,
            '--json'
          ])
          return {
            ok: true,
            mode: 'workspace',
            detail:
              kind === 'chat' || !terminalId
                ? '워크스페이스로 이동했습니다. 채팅 탭은 상단 탭에서 선택해 주세요.'
                : '워크스페이스로 이동했습니다.'
          }
        } catch (e) {
          errors.push(`worktree activate: ${(e as Error).message}`)
        }
      }

      orca.log(`session.focus failed: ${errors.join(' | ')}`)
      return {
        ok: false,
        detail: errors[0] ?? '이동할 터미널 또는 워크스페이스 정보가 없습니다.'
      }
    }
  )

  orca.panels.handle('session.pinIssue', async ({ sessionId, rawKey }) => {
    const config = await readConfig(orca)
    const docIdPrefixes = parsePrefixList(config.docIdPrefixes)
    const parsed = parseManualIssueInput(rawKey, {
      confluenceBaseUrl: config.confluenceBaseUrl,
      docIdPrefixes
    })
    if (!parsed) {
      throw new Error(
        '유효한 Jira 키(예: ENG-142), GitHub 이슈/PR(예: owner/repo#12), Confluence 페이지(CONF-123456) 또는 문서 URL을 입력해 주세요.'
      )
    }
    const pins = await readPins(orca)
    const current = pins[sessionId] ?? []
    const canonicalValue = parsed.url ?? parsed.key
    if (
      !current.some(
        (v) =>
          parseManualIssueInput(v, {
            confluenceBaseUrl: config.confluenceBaseUrl,
            docIdPrefixes
          })?.id === parsed.id
      )
    ) {
      pins[sessionId] = [...current, canonicalValue]
      await orca.storage.set(PINS_KEY, pins as never)
    }
    return refreshSnapshot(true)
  })

  orca.panels.handle('session.unpinIssue', async ({ sessionId, issueId }) => {
    const config = await readConfig(orca)
    const docIdPrefixes = parsePrefixList(config.docIdPrefixes)
    const pins = await readPins(orca)
    const current = pins[sessionId] ?? []
    const next = current.filter(
      (v) =>
        parseManualIssueInput(v, {
          confluenceBaseUrl: config.confluenceBaseUrl,
          docIdPrefixes
        })?.id !== issueId
    )
    if (next.length === 0) delete pins[sessionId]
    else pins[sessionId] = next
    await orca.storage.set(PINS_KEY, pins as never)
    return refreshSnapshot(true)
  })

  orca.panels.handle(
    'workspace.open',
    async ({ workspaceId, workspacePath }): Promise<ActionResult> => {
      if (workspaceId && orca.host.has('workspace.open')) {
        try {
          await orca.host.call('workspace.open', { workspaceId })
          return { ok: true, mode: 'workspace' }
        } catch (e) {
          orca.log(`workspace.open failed: ${(e as Error).message}`)
        }
      }
      if (workspacePath) {
        try {
          await defaultExec(resolveOrcaBinary(), [
            'worktree',
            'activate',
            '--worktree',
            `path:${workspacePath}`,
            '--json'
          ])
          return { ok: true, mode: 'workspace' }
        } catch (e) {
          return { ok: false, detail: (e as Error).message }
        }
      }
      return { ok: false, detail: '열 수 있는 워크스페이스 정보가 없습니다.' }
    }
  )

  orca.panels.handle('workspace.setStatus', async ({ selector, status }) => {
    await defaultExec(resolveOrcaBinary(), [
      'worktree',
      'set',
      '--worktree',
      selector,
      '--workspace-status',
      status,
      '--json'
    ])
    return refreshSnapshot(true)
  })

  orca.panels.handle('workspace.setComment', async ({ selector, comment }) => {
    await defaultExec(resolveOrcaBinary(), [
      'worktree',
      'set',
      '--worktree',
      selector,
      '--comment',
      comment,
      '--json'
    ])
    return refreshSnapshot(true)
  })

  orca.panels.handle('workspace.setUnread', async ({ selector, unread }) => {
    await defaultExec(resolveOrcaBinary(), [
      'worktree',
      'set',
      '--worktree',
      selector,
      unread ? '--unread' : '--read',
      '--json'
    ])
    return refreshSnapshot(true)
  })

  orca.panels.handle('workspace.rename', async ({ workspaceId, selector, name }) => {
    const trimmed = name.trim()
    if (orca.host.has('workspace.rename') && workspaceId && trimmed) {
      await orca.host.call('workspace.rename', { workspaceId, name: trimmed })
    } else {
      await defaultExec(resolveOrcaBinary(), [
        'worktree',
        'set',
        '--worktree',
        selector,
        '--display-name',
        trimmed,
        '--json'
      ])
    }
    return refreshSnapshot(true)
  })

  orca.panels.handle('workspace.addReference', async ({ selector, ref }) => {
    const trimmed = ref.trim()
    if (!trimmed) {
      throw new Error('Jira 키(예: ENG-142) 또는 이슈·PR·문서 URL을 입력해 주세요.')
    }
    const config = await readConfig(orca)
    const args = ['reference', 'add', trimmed, '--worktree', selector, '--json']
    if (config.jiraSiteId.trim() && !/^https?:\/\//i.test(trimmed)) {
      args.splice(4, 0, '--reference-site', config.jiraSiteId.trim())
    }
    await defaultExec(resolveOrcaBinary(), args)
    return refreshSnapshot(true)
  })

  orca.panels.handle('workspace.removeReference', async ({ selector, urlOrKey }) => {
    await defaultExec(resolveOrcaBinary(), [
      'reference',
      'remove',
      urlOrKey,
      '--worktree',
      selector,
      '--json'
    ])
    return refreshSnapshot(true)
  })

  orca.panels.handle('workspace.launchAgent', async ({ selector, agent }): Promise<ActionResult> => {
    try {
      await defaultExec(resolveOrcaBinary(), [
        'agent',
        'launch',
        '--agent',
        agent,
        '--worktree',
        selector,
        '--focus',
        '--json'
      ])
      scheduleRefresh()
      return { ok: true, detail: `${agent} 세션을 시작했습니다.` }
    } catch (e) {
      return { ok: false, detail: (e as Error).message }
    }
  })

  orca.panels.handle('confluence.saveAuth', async ({ baseUrl, email, apiToken }) => {
    if (typeof baseUrl === 'string') {
      await orca.settings.set('confluenceBaseUrl', baseUrl.trim())
    }
    if (typeof email === 'string') {
      if (email.trim()) await orca.secrets.set(SECRET_CONF_EMAIL, email.trim())
      else await orca.secrets.delete(SECRET_CONF_EMAIL)
    }
    if (typeof apiToken === 'string' && apiToken.trim()) {
      await orca.secrets.set(SECRET_CONF_TOKEN, apiToken.trim())
    }
    // Clear cached metadata so Confluence pages re-fetch with the new credentials.
    await orca.storage.delete(CACHE_KEY)
    return refreshSnapshot(true)
  })

  orca.panels.handle('confluence.clearAuth', async () => {
    await Promise.all([
      orca.secrets.delete(SECRET_CONF_EMAIL).catch(() => {}),
      orca.secrets.delete(SECRET_CONF_TOKEN).catch(() => {})
    ])
    await orca.storage.delete(CACHE_KEY)
    return refreshSnapshot(true)
  })

  orca.panels.handle('replay.load', async (params) => {
    return loadReplay(params)
  })

  orca.panels.handle('inbox.load', async ({ limit }) => {
    const cached = (await orca.storage.get(SNAPSHOT_KEY)) as DashboardSnapshot | null
    return loadInbox(cached, limit ?? 40)
  })

  orca.panels.handle('commits.load', async ({ workspacePath, workspaceLabel, limit }) => {
    const config = await readConfig(orca)
    return loadCommits({
      workspacePath,
      workspaceLabel,
      limit,
      jiraProjectKeys: config.jiraProjectKeys,
      ignoredKeyPrefixes: config.ignoredKeyPrefixes,
      docIdPrefixes: config.docIdPrefixes,
      confluenceBaseUrl: config.confluenceBaseUrl
    })
  })

  orca.panels.handle('commits.detail', async ({ workspacePath, hash }) => {
    return loadCommitDetail({ workspacePath, hash })
  })

  orca.panels.handle('resources.load', async () => {
    const [cached, config] = await Promise.all([
      orca.storage.get(SNAPSHOT_KEY) as Promise<DashboardSnapshot | null>,
      readConfig(orca)
    ])
    return loadResources(cached, {
      thresholds: {
        cpuAlertThresholdPct: config.cpuAlertThresholdPct,
        sessionMemoryAlertMb: config.sessionMemoryAlertMb,
        appMemoryAlertMb: config.appMemoryAlertMb
      }
    })
  })

  const subs = [
    orca.events.on('agent.status.changed', () => scheduleRefresh()),
    orca.events.on('workspace.created', () => scheduleRefresh()),
    orca.events.on('workspace.removed', () => scheduleRefresh()),
    orca.events.on('workspace.changed', () => scheduleRefresh()),
    orca.settings.onDidChange(() => scheduleRefresh())
  ]

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer)
    for (const sub of subs) sub.dispose()
  }
}
