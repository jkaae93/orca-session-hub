# Orca Session Hub (`Session & Issue Dashboard`)

**English** | [한국어](README.ko.md)

A standalone right-sidebar plugin for [Orca](https://orca.ai) that tracks every workspace and multi-agent session alongside its linked **Jira tickets, GitHub issues & PRs, Confluence pages, and external/custom documents (Notion, Google Docs, custom doc IDs)**.

## Screenshots

### Workspaces (Dark & Light Themes)

| Workspaces (Dark) | Workspaces (Light) |
| :---: | :---: |
| <img src="docs/screenshots/en/workspaces-dark.png" alt="Workspaces tab in dark theme" width="320" /> | <img src="docs/screenshots/en/workspaces-light.png" alt="Workspaces tab in light theme" width="320" /> |

### Issues & Docs, Messages, and Commits

| Issues & Docs | Messages (Notification Stack) | Commits (Git Graph) |
| :---: | :---: | :---: |
| <img src="docs/screenshots/en/issues-dark.png" alt="Issues and Docs tab" width="260" /> | <img src="docs/screenshots/en/messages-dark.png" alt="Messages notification center tab" width="260" /> | <img src="docs/screenshots/en/commits-dark.png" alt="Commits Git Graph tab" width="260" /> |

## Features (6 Tabs)

1. **Workspaces**: Full workspace overview with status, notes, unread toggle, rename, manual issue/document pin & unpin, installed-agent quick launch, and live session cards (chat + terminal).
2. **Issues & Docs**: Collapsible Jira-style list grouping active and completed/other items across Jira tickets, GitHub issues & PRs, Confluence pages, Notion/Google Docs links, and custom document IDs, with nested participating sessions.
3. **Messages**: Orca orchestration inbox (`orca orchestration inbox`) and active worker table (`worker-list`), displayed as a thread-grouped notification stack with unread tracking and one-click mark-all-read.
4. **Replay**: Read and replay chat or terminal session transcripts (`orca agent read` with terminal screen fallback) with a tool-call visibility toggle.
5. **Commits**: Per-workspace Git commit graph (`git log`) showing HEAD/branch refs, merge curves, extracted issue tags, and expandable commit details with structured changed-file stats (`M`/`A`/`D`, `+add`/`-del`).
6. **Resources**: Orca app and per-workspace/session CPU & memory diagnostics (`orca diagnostics memory`) with configurable high-usage alert thresholds.

## Installation

Install directly from GitHub via the Orca CLI:

```sh
orca plugin install jkaae93/orca-session-hub
```

When prompted during installation, review and approve the `trusted-worker` capability request. Once enabled, **Session & Issue Dashboard** appears in Orca's right sidebar and status bar.

### Local Development Install

```sh
git clone https://github.com/jkaae93/orca-session-hub.git
cd orca-session-hub
orca plugin dev watch .
```

## Settings

Configure in **Orca → Settings → Plugins → Session & Issue Dashboard**:

| Key | Default | Description |
| --- | --- | --- |
| `language` | `"auto"` | Display language for the panel UI and status bar: `auto` (system locale), `en` (English), or `ko` (Korean). You can also switch languages on the fly using the `EN` / `KO` button in the panel header. |
| `jiraProjectKeys` | `""` | Comma-separated Jira project keys to track (e.g. `ENG, PLAT`). Leave empty to auto-detect standard Jira key patterns. |
| `ignoredKeyPrefixes` | `""` | Comma-separated prefixes to ignore so they are not mistaken for Jira keys (e.g. `API, REQ, SCR`). Common technical acronyms (`UTF`, `HTTP`, etc.) are ignored automatically. |
| `docIdPrefixes` | `""` | Comma-separated custom document ID prefixes tracked separately from Jira (e.g. `RFC, ADR, PRD, C`). Useful for documentation-only sessions. |
| `jiraSiteId` | `""` | Optional Jira site ID when multiple Jira sites are connected in Orca. |
| `enableJiraLookup` | `true` | Fetch Jira ticket titles, statuses, and assignees via `orca jira issue`. |
| `enableGithubLookup` | `true` | Fetch GitHub issue and PR metadata via the `gh` CLI. |
| `enableConfluenceLookup` | `true` | Resolve Confluence page title, space, and status via REST API when a Confluence URL or `CONF-<pageId>` is detected. |
| `confluenceBaseUrl` | `""` | Base Confluence URL (e.g. `https://example.atlassian.net/wiki`). Enables automatic link generation for `CONF-<pageId>` keys. |
| `quickLaunchAgents` | `""` | Comma-separated agent IDs shown in the workspace quick-launch panel (e.g. `claude, codex`). Leave empty to auto-detect via `orca agent installed`. |
| `enableCliEnrichment` | `true` | Enrich workspaces and sessions using `orca agent list` and `orca worktree ps`. |
| `includeDoneSessions` | `true` | Include completed (`done`) sessions alongside active and waiting sessions. |
| `cacheTtlSeconds` | `180` | Metadata cache TTL in seconds (`15`–`1800`) for Jira, GitHub, and Confluence lookups. |
| `cpuAlertThresholdPct` | `100` | Session CPU percentage threshold for resource alerts (`20`–`800`). |
| `sessionMemoryAlertMb` | `1024` | Per-session memory threshold in MB for resource alerts (`128`–`16384`). |
| `appMemoryAlertMb` | `3072` | Total Orca app memory threshold in MB for resource alerts (`512`–`32768`). |

## Confluence & Document Integrations

- **Confluence**: Click the book icon in the top-right header of the panel to save your Confluence Base URL, optional email (for Atlassian Cloud Basic Auth), and API token or PAT. Credentials are stored encrypted in your OS keychain via Orca's `secrets:own` capability and are never written to plain-text settings.
- **Notion & Google Docs**: Any `notion.so`, `notion.site`, or `docs.google.com` URL found in session titles, messages, or pinned workspace links is automatically surfaced as a document item.
- **Custom Document IDs**: Configure `docIdPrefixes` (e.g. `RFC, ADR, PRD`) to track document-only sessions without polluting Jira issue lists.

## Requirements & Permissions

- **Orca**: `>= 1.4.248`
- **Optional CLIs**: `gh` (for GitHub issue/PR lookup), `git` (for Commits tab)
- **Execution Mode**: `trusted-worker`
- **Capabilities**: `storage:own`, `settings:own`, `secrets:own`, `agent:read`, `workspace:read`, `workspace:write`
- **Theme**: Automatically adapts to Orca's light and dark themes with zero external network asset dependencies.

## Development

```sh
orca plugin types .
orca plugin validate .
orca plugin test .
orca plugin check .
orca plugin dev watch .
```

## License

[MIT](LICENSE)
