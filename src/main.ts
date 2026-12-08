#!/usr/bin/env node
import { runApp } from "tui"

import { createFila } from "./app.ts"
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

const command = process.argv[2]

if (command === "mcp") {
  serveMcp("fila", "0.1.0", filaTools(load))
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
} else {
  runApp(createFila({ load }))
}
