import { execFile } from "node:child_process"

export type ActionKind = "pause" | "resume" | "run"

export interface SelfCommand {
  command: string
  args: string[]
}

export interface CommandResult {
  ok: boolean
  stderr: string
}

export class ActionError extends Error {
  override name = "ActionError"
}

export type ActionRunner = (command: string, args: string[]) => Promise<boolean>

export type ApiRunner = (command: string, args: string[]) => Promise<CommandResult>

/**
 * O `fila` que está rodando: o binário nativo ou, no modo de desenvolvimento,
 * o Node com `src/main.ts`. A TUI usa isto para delegar a ação à CLI, que fala
 * com a API e atualiza o retrato.
 */
export function selfCommand(
  script: string | undefined,
  execPath: string = process.execPath,
): SelfCommand {
  if (script !== undefined && /\.[cm]?[jt]s$/.test(script)) {
    return { command: execPath, args: [script] }
  }
  return { command: execPath, args: [] }
}

function execSelf(command: string, args: string[]): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 20_000 }, (error) => resolve(error === null))
  })
}

function execApi(command: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 20_000 }, (error, _stdout, stderr) => {
      resolve({ ok: error === null, stderr })
    })
  })
}

/** Endereço da ação na API experimental do OpenCode. */
export function actionPath(kind: ActionKind, id: string): string {
  return `/api/experimental/automation/${encodeURIComponent(id)}/${kind}`
}

/**
 * Chama a API de automação pelo próprio CLI do OpenCode, que resolve o
 * servidor e a autenticação. Lança `ActionError` quando a API recusa.
 */
export async function apply(
  kind: ActionKind,
  id: string,
  run: ApiRunner = execApi,
): Promise<void> {
  if (id.trim() === "") throw new ActionError("informe o id da automação")
  const result = await run("opencode", ["api", "POST", actionPath(kind, id)])
  if (result.ok) return
  const detail = result.stderr.trim()
  throw new ActionError(detail === "" ? "o OpenCode recusou a ação" : `o OpenCode recusou a ação: ${detail}`)
}

/** Pede à CLI do `fila` (`fila pause <id>`) para executar e regravar o retrato. */
export function perform(kind: ActionKind, id: string, run: ActionRunner = execSelf): Promise<boolean> {
  const self = selfCommand(process.argv[1])
  return run(self.command, [...self.args, kind, id])
}
