import assert from "node:assert/strict"
import { test } from "node:test"

import { createTestApp } from "tui"

import { createFila } from "../src/app.ts"
import type { Automation, Snapshot } from "../src/model.ts"

const NOW = 1_795_000_000_000

function automation(overrides: Partial<Automation> = {}): Automation {
  return {
    id: "aut_1",
    name: "Fila de PRs pessoais e de colegas",
    directory: "/home/u/projects/automacoes",
    status: "active",
    trigger: { type: "every", every: "10 minutes", tz: "UTC" },
    tz: "UTC",
    actionType: "prompt",
    nextDueAt: NOW + 120_000,
    lastRunAt: NOW - 480_000,
    lastOutcome: "fired",
    runCount: 19,
    failures: 0,
    lastOutput: "publicou revisão em owner/repo#12",
    expiresAt: null,
    createdAt: NOW - 86_400_000,
    ...overrides,
  }
}

function snapshot(...list: Automation[]): Snapshot {
  return { schema: 1, generatedAt: NOW, source: "test", automations: list }
}

function appWith(load: () => Snapshot) {
  return createTestApp({
    ...createFila({ load, now: () => NOW, onQuit: () => {} }),
    columns: 100,
    rows: 24,
  })
}

test("lista as automações com estado e próxima execução", () => {
  const app = appWith(() =>
    snapshot(
      automation(),
      automation({ id: "aut_2", name: "Anomalias", lastOutcome: "failed", runCount: 194 }),
    ),
  )
  app.settle()
  const screen = app.screen().join("\n")
  assert.match(screen, /fila · automações do opencode/)
  assert.match(screen, /2 ativas/)
  assert.match(screen, /Fila de PRs pessoais e de colegas/)
  assert.match(screen, /Anomalias/)
  assert.match(screen, /falhou/)
  assert.match(screen, /em 2m/)
})

test("enter abre os detalhes da automação escolhida", () => {
  const app = appWith(() => snapshot(automation()))
  app.settle()
  app.press("enter")
  app.settle()
  const screen = app.screen().join("\n")
  assert.match(screen, /último output/)
  assert.match(screen, /diretório/)
  assert.match(screen, /publicou revisão/)
  app.press("escape")
  app.settle()
  assert.match(app.screen().join("\n"), /próxima/)
})

test("o filtro esconde o que não casa", () => {
  const app = appWith(() =>
    snapshot(automation(), automation({ id: "aut_2", name: "Anomalias" })),
  )
  app.settle()
  app.press("/")
  app.settle()
  app.type("anom")
  app.settle()
  const screen = app.screen().join("\n")
  assert.match(screen, /Anomalias/)
  assert.doesNotMatch(screen, /Fila de PRs/)
})

test("escape no filtro limpa a busca e volta à lista completa", () => {
  const app = appWith(() =>
    snapshot(automation(), automation({ id: "aut_2", name: "Anomalias" })),
  )
  app.settle()
  app.press("/")
  app.settle()
  app.type("anom")
  app.press("escape")
  app.settle()
  const screen = app.screen().join("\n")
  assert.match(screen, /Anomalias/)
  assert.match(screen, /Fila de PRs/)
  assert.doesNotMatch(screen, /filtro:/)
})

test("escape na lista remove um filtro já aplicado", () => {
  const app = appWith(() =>
    snapshot(automation(), automation({ id: "aut_2", name: "Anomalias" })),
  )
  app.settle()
  app.press("/")
  app.settle()
  app.type("anom")
  app.press("enter")
  app.settle()
  assert.doesNotMatch(app.screen().join("\n"), /Fila de PRs/)
  app.press("escape")
  app.settle()
  assert.match(app.screen().join("\n"), /Fila de PRs/)
})

test("sem retrato, explica o que fazer em vez de quebrar", () => {
  const app = appWith(() => {
    throw new Error("nenhum retrato em /tmp/x; rode `npm run collect`")
  })
  app.settle()
  const screen = app.screen().join("\n")
  assert.match(screen, /Sem retrato/)
  assert.match(screen, /npm run collect/)
})

test("automação atrasada aparece marcada", () => {
  const app = appWith(() => snapshot(automation({ nextDueAt: NOW - 60_000 })))
  app.settle()
  const screen = app.screen().join("\n")
  assert.match(screen, /atrasada/)
})

test("ctrl+t pede confirmação e pausa", async () => {
  const calls: Array<[string, string]> = []
  const app = createTestApp({
    ...createFila({
      load: () => snapshot(automation()),
      now: () => NOW,
      onQuit: () => {},
      action: async (kind, id) => {
        calls.push([kind, id])
        return true
      },
    }),
    columns: 100,
    rows: 24,
  })
  app.settle()
  app.press("ctrl+t")
  app.settle()
  assert.match(app.screen().join("\n"), /pausar "Fila de PRs pessoais e de colegas"/)
  app.press("enter")
  await new Promise((resolve) => setImmediate(resolve))
  app.settle()
  assert.deepEqual(calls, [["pause", "aut_1"]])
  assert.match(app.screen().join("\n"), /pausar ok/)
})

test("ctrl+t em automação pausada retoma", async () => {
  const calls: Array<[string, string]> = []
  const app = createTestApp({
    ...createFila({
      load: () => snapshot(automation({ status: "paused" })),
      now: () => NOW,
      onQuit: () => {},
      action: async (kind, id) => {
        calls.push([kind, id])
        return true
      },
    }),
    columns: 100,
    rows: 24,
  })
  app.settle()
  app.press("ctrl+t")
  app.settle()
  assert.match(app.screen().join("\n"), /retomar "Fila de PRs pessoais e de colegas"/)
  app.press("enter")
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(calls, [["resume", "aut_1"]])
})

test("ctrl+o confirma rodar agora", async () => {
  const calls: Array<[string, string]> = []
  const app = createTestApp({
    ...createFila({
      load: () => snapshot(automation()),
      now: () => NOW,
      onQuit: () => {},
      action: async (kind, id) => {
        calls.push([kind, id])
        return true
      },
    }),
    columns: 100,
    rows: 24,
  })
  app.settle()
  app.press("ctrl+o")
  app.settle()
  assert.match(app.screen().join("\n"), /rodar agora "Fila de PRs pessoais e de colegas"/)
  app.press("enter")
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(calls, [["run", "aut_1"]])
})
