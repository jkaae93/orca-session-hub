// Self-contained inline SVG icons matching Stitch's Material Symbols vocabulary (no network requests).

export type IconSize = 'sm' | 'md' | 'lg'

const ICON_PATHS: Record<string, string> = {
  refresh: 'M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6',
  warning: 'M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0ZM12 9v4M12 17h.01',
  close: 'M18 6 6 18M6 6l12 12',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.35-4.35',
  folder_open: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v1M3 10h18l-1.5 9a2 2 0 0 1-2 1.5H6.5a2 2 0 0 1-2-1.5L3 10Z',
  task_alt: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  forum: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
  commit: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 12h6M16 12h6',
  memory: 'M6 6h12v12H6zM9 1v5M15 1v5M9 18v5M15 18v5M1 9h5M1 15h5M18 9h5M18 15h5',
  expand_more: 'M6 9l6 6 6-6',
  expand_less: 'M18 15l-6-6-6 6',
  chevron_right: 'M9 6l6 6-6 6',
  bookmark: 'M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z',
  push_pin: 'M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6z',
  radio_button_checked: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  radio_button_unchecked: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
  mark_chat_unread: 'M21 11.5V15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h9M19 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  mark_email_read: 'M22 10V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h8M22 6l-10 7L2 6M15 19l2 2 4-4',
  play_circle: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM10 8l6 4-6 4V8z',
  open_in_new: 'M14 3h7v7M10 14 21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5',
  tune: 'M4 6h16M4 12h16M4 18h16M8 4v4M16 10v4M10 16v4',
  save: 'M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2ZM17 21v-8H7v8M7 3v5h8',
  drive_file_rename_outline: 'M12 20h9M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z',
  add_link: 'M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L10 5.93M14 11a5 5 0 0 0-7.07 0l-2.12 2.12a5 5 0 1 0 7.07 7.07L14 18.07',
  link: 'M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L10 5.93M14 11a5 5 0 0 0-7.07 0l-2.12 2.12a5 5 0 1 0 7.07 7.07L14 18.07',
  smart_toy: 'M12 2v3M6 8h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM9 13h.01M15 13h.01M9 16h6',
  code: 'M16 18l6-6-6-6M8 6l-6 6 6 6',
  auto_awesome: 'M12 3l1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8L12 3ZM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z',
  assignment: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 12h6M9 16h4',
  chat_bubble: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  merge_type: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 9a9 9 0 0 1-9 9',
  error: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 8v4M12 16h.01',
  terminal: 'M4 17l6-6-6-6M12 19h8',
  hourglass_top: 'M5 2h14M5 22h14M6 2v4a6 6 0 0 0 12 0V2M6 22v-4a6 6 0 0 1 12 0v4',
  sensors: 'M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2ZM8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7M5.5 18.5a9.2 9.2 0 0 1 0-13M18.5 5.5a9.2 9.2 0 0 1 0 13',
  adjust: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  unfold_more: 'M7 15l5 5 5-5M7 9l5-5 5 5',
  unfold_less: 'M7 20l5-5 5 5M7 4l5 5 5-5',
  check_circle: 'M22 11.08V12a10 10 0 1 1-5.93-9.14M22 4 12 14.01l-3-3',
  person: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z',
  build: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76Z',
  menu_book: 'M2 4h7a4 4 0 0 1 3 1.4A4 4 0 0 1 15 4h7v15h-7a3 3 0 0 0-3 2 3 3 0 0 0-3-2H2V4ZM12 5.4V21',
  description: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6ZM14 2v6h6M8 13h8M8 17h5',
  key: 'M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.78 7.78 5.5 5.5 0 0 1 7.78-7.78Zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4'
}

export function iconSvg(name: string, size: IconSize = 'md'): string {
  const d = ICON_PATHS[name] ?? ICON_PATHS.radio_button_unchecked
  return `<svg class="icon icon-${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`
}

export type AgentProvider =
  | 'claude'
  | 'codex'
  | 'antigravity'
  | 'gemini'
  | 'cursor'
  | 'copilot'
  | 'opencode'
  | 'muse'
  | 'unknown'

export function resolveAgentProvider(agent: string): AgentProvider {
  const lower = agent.toLowerCase()
  if (lower.includes('claude') || lower.includes('anthropic')) return 'claude'
  if (lower.includes('codex') || lower.includes('openai') || lower.includes('gpt')) return 'codex'
  if (lower.includes('antigravity') || lower.includes('agy')) return 'antigravity'
  if (lower.includes('gemini')) return 'gemini'
  if (lower.includes('cursor')) return 'cursor'
  if (lower.includes('copilot')) return 'copilot'
  if (lower.includes('opencode')) return 'opencode'
  if (lower.includes('muse')) return 'muse'
  return 'unknown'
}

function buildOpenAiBlossomBody(): string {
  // 6-fold rotational symmetric OpenAI / Codex knot centered at (12, 12)
  const petal =
    '<path d="M12 8.7 L12 3.8 A3.8 3.8 0 0 1 18.6 6.3 L14.9 10.3" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'
  return [0, 60, 120, 180, 240, 300]
    .map((deg) => (deg === 0 ? petal : `<g transform="rotate(${deg} 12 12)">${petal}</g>`))
    .join('')
}

function buildClaudeSunburstBody(): string {
  // Anthropic / Claude radial sunburst spark mark centered at (12, 12)
  const rays: [number, number, number, number][] = [
    [12, 12, 12, 2.6],
    [12, 12, 15.6, 3.8],
    [12, 12, 19.6, 5.8],
    [12, 12, 21.1, 10.2],
    [12, 12, 20.4, 15.2],
    [12, 12, 16.8, 19.8],
    [12, 12, 12.2, 21.4],
    [12, 12, 7.6, 20.1],
    [12, 12, 4.1, 16.2],
    [12, 12, 2.9, 11.4],
    [12, 12, 4.5, 6.4],
    [12, 12, 8.2, 3.7]
  ]
  const lines = rays
    .map(
      ([x1, y1, x2, y2]) =>
        `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round"/>`
    )
    .join('')
  return `${lines}<circle cx="12" cy="12" r="2.7" fill="currentColor"/>`
}

export function agentIconSvg(agent: string, size: IconSize = 'sm'): string {
  const provider = resolveAgentProvider(agent)
  if (provider === 'claude') {
    return `<svg class="icon icon-${size}" viewBox="0 0 24 24" aria-hidden="true">${buildClaudeSunburstBody()}</svg>`
  }
  if (provider === 'codex') {
    return `<svg class="icon icon-${size}" viewBox="0 0 24 24" aria-hidden="true">${buildOpenAiBlossomBody()}</svg>`
  }
  if (provider === 'antigravity') {
    // Google Antigravity floating arch mark
    return `<svg class="icon icon-${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3.2c1.65 0 2.95 1.45 4.45 5.2l2.9 7.35c.85 2.15.25 3.6-1.05 3.95-1.15.32-2.45-.45-3.9-2.05-.92-1.02-1.7-1.6-2.4-1.6s-1.48.58-2.4 1.6c-1.45 1.6-2.75 2.37-3.9 2.05-1.3-.35-1.9-1.8-1.05-3.95l2.9-7.35C9.05 4.65 10.35 3.2 12 3.2Z"/></svg>`
  }
  if (provider === 'gemini') {
    // Google Gemini 4-point star
    return `<svg class="icon icon-${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2c.65 6.1 3.9 9.35 10 10-6.1.65-9.35 3.9-10 10-.65-6.1-3.9-9.35-10-10 6.1-.65 9.35-3.9 10-10Z"/></svg>`
  }
  if (provider === 'cursor') {
    // Cursor 3D isometric prism mark
    return `<svg class="icon icon-${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><polygon points="12,2.5 20.5,7.25 20.5,16.75 12,21.5 3.5,16.75 3.5,7.25"/><path d="M12 12 20.5 7.25M12 12v9.5M12 12 3.5 7.25"/><polygon points="12,12 20.5,7.25 12,2.5 3.5,7.25" fill="currentColor" fill-opacity="0.28"/></svg>`
  }
  if (provider === 'copilot') {
    // GitHub Copilot visor mark
    return `<svg class="icon icon-${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11.5C4 7.5 7.2 5 12 5s8 2.5 8 6.5v3c0 2.5-2 4.5-4.5 4.5h-7C6 19 4 17 4 14.5v-3Z"/><path d="M9.2 11.8v2.6M14.8 11.8v2.6M2.5 13h1.5M20 13h1.5"/></svg>`
  }
  if (provider === 'opencode') {
    // OpenCode nested square frame mark
    return `<svg class="icon icon-${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2.5"/><rect x="9" y="9" width="6" height="6" fill="currentColor" stroke="none"/></svg>`
  }
  if (provider === 'muse') {
    return iconSvg('auto_awesome', size)
  }
  return iconSvg('smart_toy', size)
}
