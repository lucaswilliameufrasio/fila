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
