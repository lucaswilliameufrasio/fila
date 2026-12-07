import { readFileSync } from "node:fs"
import { join } from "node:path"

import type { Snapshot } from "./model.ts"

function home(): string {
  return process.env.HOME ?? ""
}

export function defaultPaths(): { database: string; snapshot: string } {
  const stateHome = process.env.XDG_STATE_HOME ?? join(home(), ".local", "state")
  return {
    database: process.env.FILA_DB ?? join(home(), ".local", "share", "opencode", "opencode.db"),
    snapshot: process.env.FILA_SNAPSHOT ?? join(stateHome, "fila", "snapshot.json"),
  }
}

/** Lê o retrato gravado pelo `collect`; lança com uma mensagem clara quando não dá. */
export function fileLoader(path: string): () => Snapshot {
  return () => {
    let raw: string
    try {
      raw = readFileSync(path, "utf8")
    } catch (error) {
      const code = (error as { code?: string }).code
      if (code === "ENOENT") {
        throw new Error(`nenhum retrato em ${path}; rode \`fila collect\``)
      }
      throw error
    }
    const parsed = JSON.parse(raw) as Snapshot
    if (parsed.schema !== 1 || !Array.isArray(parsed.automations)) {
      throw new Error(`retrato em ${path} não é da versão 1`)
    }
    return parsed
  }
}
