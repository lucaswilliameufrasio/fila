/**
 * Lê a tabela `automation` do OpenCode e grava um retrato em JSON.
 * Roda no Node (usa `node:sqlite`); a TUI só lê o arquivo.
 */
import { randomUUID } from "node:crypto"
import { mkdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { dirname } from "node:path"
import { DatabaseSync } from "node:sqlite"

import {
  type Automation,
  type AutomationOutcome,
  type AutomationStatus,
  parseTrigger,
  type Snapshot,
} from "./model.ts"
import { defaultPaths } from "./paths.ts"

const OUTPUT_LIMIT = 8000

interface Row {
  id: string
  name: string
  directory: string
  status: string
  trigger: string
  tz: string
  action: string
  next_due_at: number | null
  last_run_at: number | null
  last_outcome: string | null
  run_count: number
  failures: number
  last_output: string | null
  expires_at: number | null
  time_created: number
}

function actionTypeOf(raw: string): Automation["actionType"] {
  try {
    const value = JSON.parse(raw) as { type?: string }
    if (value.type === "prompt" || value.type === "code" || value.type === "shell") return value.type
  } catch {
    // cai no padrão
  }
  return "prompt"
}

function statusOf(raw: string): AutomationStatus {
  if (raw === "paused" || raw === "done") return raw
  return "active"
}

function outcomeOf(raw: string | null): AutomationOutcome | null {
  if (raw === null) return null
  if (
    raw === "fired" ||
    raw === "late" ||
    raw === "skipped" ||
    raw === "disabled" ||
    raw === "failed" ||
    raw === "expired"
  ) {
    return raw
  }
  return null
}

function truncate(text: string): string {
  if (text.length <= OUTPUT_LIMIT) return text
  return `${text.slice(0, OUTPUT_LIMIT)}\n… (cortado)`
}

/** Abre o banco só para leitura e devolve as automações. */
export function readAutomations(database: string): Automation[] {
  const db = new DatabaseSync(database, { readOnly: true })
  try {
    const exists = db
      .prepare("select name from sqlite_master where type = 'table' and name = 'automation'")
      .get() as { name?: string } | undefined
    if (!exists) {
      throw new Error("a tabela `automation` não existe neste banco")
    }
    const rows = db
      .prepare(
        `select id, name, directory, status, trigger, tz, action, next_due_at, last_run_at,
                last_outcome, run_count, failures, last_output, expires_at, time_created
         from automation
         order by time_created desc`,
      )
      .all() as unknown as Row[]

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      directory: row.directory,
      status: statusOf(row.status),
      trigger: parseTrigger(row.trigger),
      tz: row.tz,
      actionType: actionTypeOf(row.action),
      nextDueAt: row.next_due_at,
      lastRunAt: row.last_run_at,
      lastOutcome: outcomeOf(row.last_outcome),
      runCount: row.run_count,
      failures: row.failures,
      lastOutput: truncate(row.last_output ?? ""),
      expiresAt: row.expires_at,
      createdAt: row.time_created,
    }))
  } finally {
    db.close()
  }
}

export function buildSnapshot(database: string, now: number): Snapshot {
  return {
    schema: 1,
    generatedAt: now,
    source: database,
    automations: readAutomations(database),
  }
}

/** Temporário exclusivo por execução; nunca colide com outro coletor. */
export function temporaryPath(path: string): string {
  return `${path}.${process.pid}.${randomUUID()}.tmp`
}

export function writeAtomic(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const temporary = temporaryPath(path)
  try {
    writeFileSync(temporary, content, { mode: 0o600 })
    renameSync(temporary, path)
  } catch (error) {
    try {
      unlinkSync(temporary)
    } catch {
      // já foi renomeado ou nem chegou a existir
    }
    throw error
  }
}

export function collect(now: number = Date.now()): Snapshot {
  const paths = defaultPaths()
  const snapshot = buildSnapshot(paths.database, now)
  writeAtomic(paths.snapshot, `${JSON.stringify(snapshot, null, 2)}\n`)
  return snapshot
}

const invokedDirectly = process.argv[1]?.endsWith("collect.ts") ?? false

if (invokedDirectly) {
  try {
    const snapshot = collect()
    const counts = { active: 0, paused: 0, done: 0 }
    for (const automation of snapshot.automations) counts[automation.status]++
    console.log(
      `fila: ${snapshot.automations.length} automações (${counts.active} ativas, ${counts.paused} pausadas, ${counts.done} concluídas) em ${defaultPaths().snapshot}`,
    )
  } catch (error) {
    console.error(`fila collect: ${(error as Error).message}`)
    process.exit(1)
  }
}
