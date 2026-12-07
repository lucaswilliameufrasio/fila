import { execFile } from "node:child_process"

export type ActionKind = "pause" | "resume" | "run"

/** Fala com o shim `fila`, que chama a API do OpenCode e atualiza o retrato. */
export function perform(kind: ActionKind, id: string): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("fila", [kind, id], { timeout: 20_000 }, (error) => resolve(error === null))
  })
}
