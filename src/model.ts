/** O que o `fila` sabe sobre uma automação, sem nada do banco além do essencial. */
export type AutomationStatus = "active" | "paused" | "done"

export type AutomationOutcome = "fired" | "late" | "skipped" | "disabled" | "failed" | "expired"

export type Trigger =
  | { type: "at"; at: string; tz?: string }
  | { type: "every"; every: string; tz?: string }
  | { type: "cron"; cron: string; tz?: string }
  | { type: "event"; server: string; event: string }

export interface Automation {
  id: string
  name: string
  directory: string
  status: AutomationStatus
  trigger: Trigger
  tz: string
  actionType: "prompt" | "code" | "shell"
  nextDueAt: number | null
  lastRunAt: number | null
  lastOutcome: AutomationOutcome | null
  runCount: number
  failures: number
  lastOutput: string
  expiresAt: number | null
  createdAt: number
}

export interface Snapshot {
  schema: 1
  generatedAt: number
  source: string
  automations: Automation[]
}

const STATUS_ORDER: Record<AutomationStatus, number> = { active: 0, paused: 1, done: 2 }

export function statusLabel(status: AutomationStatus): string {
  if (status === "active") return "ativa"
  if (status === "paused") return "pausada"
  return "concluída"
}

export function statusGlyph(status: AutomationStatus): string {
  if (status === "active") return "●"
  if (status === "paused") return "◐"
  return "✓"
}

export function outcomeLabel(outcome: AutomationOutcome | null): string {
  if (outcome === null) return "—"
  if (outcome === "fired") return "rodou"
  if (outcome === "late") return "atrasou"
  if (outcome === "skipped") return "pulou"
  if (outcome === "disabled") return "pausada"
  if (outcome === "failed") return "falhou"
  return "expirou"
}

function pad(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

function span(ms: number): string {
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))}s`
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h`
  return `${Math.round(hours / 24)}d`
}

/** "agora", "há 8m" ou "em 2m", a partir do relógio que a tela mostra. */
export function relTime(at: number | null, now: number): string {
  if (at === null) return "—"
  const delta = at - now
  const abs = Math.abs(delta)
  if (abs < 20_000) return "agora"
  return delta > 0 ? `em ${span(abs)}` : `há ${span(abs)}`
}

/** A hora local; com o dia junto quando não é hoje. */
export function clock(at: number, now: number): string {
  const date = new Date(at)
  const today = new Date(now)
  const sameDay =
    date.getFullYear() === today.getFullYear() &&
    date.getMonth() === today.getMonth() &&
    date.getDate() === today.getDate()
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`
  if (sameDay) return time
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)} ${time}`
}

export function triggerLabel(trigger: Trigger): string {
  if (trigger.type === "at") return `uma vez em ${trigger.at}`
  if (trigger.type === "every") return `a cada ${trigger.every}`
  if (trigger.type === "cron") return `cron ${trigger.cron}`
  return `${trigger.server}:${trigger.event}`
}

export function isOverdue(automation: Automation, now: number): boolean {
  return (
    automation.status === "active" &&
    automation.nextDueAt !== null &&
    automation.nextDueAt < now - 30_000
  )
}

/** A próxima execução, ou "atrasada" quando o horário já passou. */
export function dueLabel(automation: Automation, now: number): string {
  if (automation.status !== "active") return "—"
  if (automation.nextDueAt === null) return "—"
  if (isOverdue(automation, now)) return "atrasada"
  return relTime(automation.nextDueAt, now)
}

/** Ativas primeiro (pela próxima execução), depois pausadas, depois concluídas. */
export function sortForQueue(list: readonly Automation[]): Automation[] {
  return list.slice().sort((left, right) => {
    const byStatus = STATUS_ORDER[left.status] - STATUS_ORDER[right.status]
    if (byStatus !== 0) return byStatus
    if (left.nextDueAt !== null && right.nextDueAt !== null && left.nextDueAt !== right.nextDueAt) {
      return left.nextDueAt - right.nextDueAt
    }
    if (left.nextDueAt === null && right.nextDueAt !== null) return 1
    if (left.nextDueAt !== null && right.nextDueAt === null) return -1
    return left.name < right.name ? -1 : left.name > right.name ? 1 : 0
  })
}

/** Busca simples no nome, no diretório e no estado. */
export function matchesQuery(automation: Automation, query: string): boolean {
  const needle = query.trim().toLowerCase()
  if (needle === "") return true
  return (
    automation.name.toLowerCase().includes(needle) ||
    automation.directory.toLowerCase().includes(needle) ||
    automation.status.includes(needle) ||
    statusLabel(automation.status).includes(needle) ||
    (automation.lastOutcome ?? "").includes(needle) ||
    outcomeLabel(automation.lastOutcome).includes(needle)
  )
}

export function countByStatus(list: readonly Automation[]): Record<AutomationStatus, number> {
  const counts: Record<AutomationStatus, number> = { active: 0, paused: 0, done: 0 }
  for (const automation of list) counts[automation.status]++
  return counts
}

export function parseTrigger(raw: string): Trigger {
  try {
    const value = JSON.parse(raw) as Trigger
    if (value.type === "at" || value.type === "every" || value.type === "cron" || value.type === "event") {
      return value
    }
  } catch {
    // Um gatilho ilegível não derruba o painel.
  }
  return { type: "event", server: "?", event: "trigger ilegível" }
}

export function actionLabel(actionType: string): string {
  if (actionType === "prompt") return "prompt"
  if (actionType === "code") return "código"
  if (actionType === "shell") return "shell"
  return actionType
}
