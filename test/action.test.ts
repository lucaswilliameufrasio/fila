import assert from "node:assert/strict"
import { test } from "node:test"

import {
  actionPath,
  ActionError,
  apply,
  perform,
  selfCommand,
  type CommandResult,
} from "../src/action.ts"

test("a ação vira POST no endpoint experimental do OpenCode", async () => {
  const calls: Array<[string, string[]]> = []
  await apply("pause", "aut_1", async (command, args) => {
    calls.push([command, args])
    return { ok: true, stderr: "" }
  })
  assert.deepEqual(calls, [
    ["opencode", ["api", "POST", "/api/experimental/automation/aut_1/pause"]],
  ])
  assert.equal(actionPath("run", "aut_1"), "/api/experimental/automation/aut_1/run")
})

test("id é escapado no caminho da API", () => {
  assert.equal(actionPath("resume", "aut/../x"), "/api/experimental/automation/aut%2F..%2Fx/resume")
})

test("a recusa da API vira ActionError com o motivo", async () => {
  const runner = async (): Promise<CommandResult> => ({ ok: false, stderr: "HTTP 404 Not Found\n" })
  await assert.rejects(apply("run", "aut_1", runner), (error: unknown) => {
    assert.ok(error instanceof ActionError)
    assert.match(error.message, /HTTP 404 Not Found/)
    return true
  })
})

test("id vazio não chega a chamar a API", async () => {
  let called = false
  const runner = async (): Promise<CommandResult> => {
    called = true
    return { ok: true, stderr: "" }
  }
  await assert.rejects(apply("pause", "  ", runner), ActionError)
  assert.equal(called, false)
})

test("a TUI delega para a mesma CLI que está rodando", async () => {
  const calls: Array<[string, string[]]> = []
  const ok = await perform("run", "aut_1", async (command, args) => {
    calls.push([command, args])
    return true
  })
  assert.equal(ok, true)
  const self = selfCommand(process.argv[1])
  assert.deepEqual(calls, [[self.command, [...self.args, "run", "aut_1"]]])
})

test("selfCommand reconhece script em Node e binário nativo", () => {
  assert.deepEqual(selfCommand("/repo/src/main.ts", "/usr/bin/node"), {
    command: "/usr/bin/node",
    args: ["/repo/src/main.ts"],
  })
  assert.deepEqual(selfCommand(undefined, "/repo/fila"), {
    command: "/repo/fila",
    args: [],
  })
  assert.deepEqual(selfCommand("pause", "/repo/fila"), { command: "/repo/fila", args: [] })
})
