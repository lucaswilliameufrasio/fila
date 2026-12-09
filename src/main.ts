#!/usr/bin/env node
import { runApp } from "tui"

import { type ActionKind, apply } from "./action.ts"
import { createFila } from "./app.ts"
import { collect } from "./collect.ts"
import { serveMcp } from "./mcp.ts"
import { defaultPaths, fileLoader } from "./paths.ts"
import { filaTools } from "./tools.ts"
import {
  clearWatchState,
  defaultWatchStatePath,
  notify,
  readWatchState,
  writeWatchState,
} from "./notify.ts"
import { findProblems, formatProblems, hasProblems, problemsSignature, shouldNotify } from "./watch.ts"

import { VERSION } from "./version.ts"

const HELP = `fila — automações do OpenCode

uso:
  fila                            abre a TUI
  fila collect                    lê o banco do OpenCode e regrava o retrato
  fila pause|resume|run <id>      pausa, retoma ou roda uma automação agora
  fila watch [--json] [--notify]  confere as automações e sai com 0 (ok) ou 1
  fila mcp                        servidor MCP (stdio, somente leitura)
  fila --version                  mostra a versão
  fila --help                     mostra esta ajuda`

if (process.argv.includes("--help") || process.argv.includes("-h")) {
  console.log(HELP)
  process.exit(0)
}

if (process.argv.includes("--version") || process.argv.includes("-v")) {
  console.log(`fila ${VERSION}`)
  process.exit(0)
}

const paths = defaultPaths()
const load = fileLoader(paths.snapshot)

async function runWatch(): Promise<number> {
  const now = Date.now()
  const problems = findProblems(load(), now)
  const ok = !hasProblems(problems)
  const lines = formatProblems(problems, now)
  const json = process.argv.includes("--json")

  if (json) {
    console.log(JSON.stringify({ ok, ...problems }, null, 2))
  } else {
    for (const line of lines) console.log(line)
  }

  if (!json && process.argv.includes("--notify")) {
    const path = defaultWatchStatePath()
    const signature = problemsSignature(problems)
    if (ok) {
      clearWatchState(path)
    } else if (shouldNotify(signature, readWatchState(path), now)) {
      const sent = await notify("fila: automação com problema", lines.join("\n"))
      if (sent) writeWatchState(path, { signature, notifiedAt: now })
    }
  }

  return ok ? 0 : 1
}

function isActionKind(value: string | undefined): value is ActionKind {
  return value === "pause" || value === "resume" || value === "run"
}

function runCollect(): number {
  try {
    const snapshot = collect()
    const counts = { active: 0, paused: 0, done: 0 }
    for (const automation of snapshot.automations) counts[automation.status]++
    console.log(
      `fila: ${snapshot.automations.length} automações (${counts.active} ativas, ${counts.paused} pausadas, ${counts.done} concluídas) em ${paths.snapshot}`,
    )
    return 0
  } catch (error) {
    console.error(`fila collect: ${(error as Error).message}`)
    return 1
  }
}

async function runAction(kind: ActionKind): Promise<number> {
  const id = process.argv[3]
  if (id === undefined || id.trim() === "") {
    console.error(`fila ${kind}: informe o id da automação`)
    return 2
  }

  try {
    await apply(kind, id)
  } catch (error) {
    console.error(`fila ${kind}: ${(error as Error).message}`)
    return 1
  }

  try {
    collect()
  } catch (error) {
    console.error(`fila ${kind}: ação aplicada, mas o retrato não foi atualizado: ${(error as Error).message}`)
    return 1
  }

  console.log(`fila ${kind}: ${id} ok`)
  return 0
}

const command = process.argv[2]

if (command === "mcp") {
  serveMcp("fila", "0.1.0", filaTools(load))
} else if (command === "collect") {
  process.exitCode = runCollect()
} else if (command === "watch") {
  runWatch().then(
    (code) => {
      process.exitCode = code
    },
    (error: unknown) => {
      console.error(`fila watch: ${(error as Error).message}`)
      process.exitCode = 2
    },
  )
} else if (isActionKind(command)) {
  runAction(command).then(
    (code) => {
      process.exitCode = code
    },
    (error: unknown) => {
      console.error(`fila ${command}: ${(error as Error).message}`)
      process.exitCode = 2
    },
  )
} else {
  runApp(createFila({ load }))
}
