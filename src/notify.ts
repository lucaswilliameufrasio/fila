/** Aviso de desktop e o estado que evita repetir o mesmo alerta. */
import { execFile } from "node:child_process"
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import type { WatchState } from "./watch.ts"

export function defaultWatchStatePath(): string {
  const base = process.env.XDG_STATE_HOME ?? join(process.env.HOME ?? "", ".local", "state")
  return process.env.FILA_WATCH_STATE ?? join(base, "fila", "watch.json")
}

export function readWatchState(path: string): WatchState | null {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as WatchState
    if (typeof parsed.notifiedAt !== "number" || typeof parsed.signature !== "string") return null
    return parsed
  } catch {
    return null
  }
}

export function writeWatchState(path: string, state: WatchState): void {
  mkdirSync(dirname(path), { recursive: true })
  const temporary = `${path}.tmp`
  writeFileSync(temporary, JSON.stringify(state))
  renameSync(temporary, path)
}

export function clearWatchState(path: string): void {
  try {
    unlinkSync(path)
  } catch {
    // já não existia
  }
}

/** `notify-send`; false quando não dá para avisar. */
export function notify(title: string, body: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("notify-send", ["-a", "fila", "-u", "normal", title, body], { timeout: 5000 }, (error) => {
      resolve(error === null)
    })
  })
}
