/** O que precisa de atenção: falha, atraso e retrato velho. */
import { type Automation, relTime, type Snapshot } from "./model.ts"

export interface Problems {
  generatedAt: number
  snapshotAgeSeconds: number
  stale: boolean
  failed: Automation[]
  overdue: Automation[]
}

export function findProblems(
  snapshot: Snapshot,
  now: number,
  staleAfterMs = 10 * 60_000,
  overdueAfterMs = 5 * 60_000,
): Problems {
  return {
    generatedAt: snapshot.generatedAt,
    snapshotAgeSeconds: Math.round((now - snapshot.generatedAt) / 1000),
    stale: now - snapshot.generatedAt > staleAfterMs,
    failed: snapshot.automations.filter((automation) => automation.lastOutcome === "failed"),
    overdue: snapshot.automations.filter(
      (automation) =>
        automation.status === "active" &&
        automation.nextDueAt !== null &&
        automation.nextDueAt < now - overdueAfterMs,
    ),
  }
}

export function hasProblems(problems: Problems): boolean {
  return problems.stale || problems.failed.length > 0 || problems.overdue.length > 0
}

export function formatProblems(problems: Problems, now: number): string[] {
  const lines: string[] = []
  if (problems.stale) {
    lines.push(`retrato parado há ${relTime(problems.generatedAt, now).replace("há ", "")}`)
  }
  for (const automation of problems.failed) {
    lines.push(`falhou: ${automation.name} (${relTime(automation.lastRunAt, now)})`)
  }
  for (const automation of problems.overdue) {
    lines.push(`atrasada: ${automation.name} (${relTime(automation.nextDueAt, now)})`)
  }
  if (lines.length === 0) lines.push("nada falhando, atrasado ou velho")
  return lines
}

export interface WatchState {
  signature: string
  notifiedAt: number
}

/** Muda quando muda o conjunto de problemas; serve para não repetir o aviso. */
export function problemsSignature(problems: Problems): string {
  const parts: string[] = []
  if (problems.stale) parts.push("stale")
  for (const automation of problems.failed) parts.push(`failed:${automation.id}`)
  for (const automation of problems.overdue) parts.push(`overdue:${automation.id}`)
  return parts.sort().join("|")
}

export function shouldNotify(
  signature: string,
  previous: WatchState | null,
  now: number,
  cooldownMs = 6 * 60 * 60_000,
): boolean {
  if (signature === "") return false
  if (previous === null) return true
  if (previous.signature !== signature) return true
  return now - previous.notifiedAt >= cooldownMs
}
