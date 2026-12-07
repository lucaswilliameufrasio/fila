import assert from "node:assert/strict"
import { test } from "node:test"

import {
  type Automation,
  clock,
  countByStatus,
  dueLabel,
  matchesQuery,
  parseTrigger,
  relTime,
  sortForQueue,
  triggerLabel,
} from "../src/model.ts"

const NOW = 1_795_000_000_000

function automation(overrides: Partial<Automation> = {}): Automation {
  return {
    id: "aut_1",
    name: "Fila de PRs",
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
    lastOutput: "",
    expiresAt: null,
    createdAt: NOW - 86_400_000,
    ...overrides,
  }
}

test("relTime fala em passado, futuro e agora", () => {
  assert.equal(relTime(null, NOW), "—")
  assert.equal(relTime(NOW - 5_000, NOW), "agora")
  assert.equal(relTime(NOW - 480_000, NOW), "há 8m")
  assert.equal(relTime(NOW + 120_000, NOW), "em 2m")
  assert.equal(relTime(NOW - 3 * 86_400_000, NOW), "há 3d")
})

test("dueLabel marca atraso só para ativa vencida", () => {
  assert.equal(dueLabel(automation(), NOW), "em 2m")
  assert.equal(dueLabel(automation({ nextDueAt: NOW - 60_000 }), NOW), "atrasada")
  assert.equal(dueLabel(automation({ status: "paused", nextDueAt: NOW - 60_000 }), NOW), "—")
  assert.equal(dueLabel(automation({ nextDueAt: null }), NOW), "—")
})

test("clock mostra o dia quando não é hoje", () => {
  const today = new Date(NOW)
  today.setHours(7, 22, 0, 0)
  assert.equal(clock(today.getTime(), NOW), "07:22")
  assert.equal(clock(NOW - 2 * 86_400_000, NOW).includes("/"), true)
})

test("sortForQueue põe ativas primeiro, pela próxima execução", () => {
  const late = automation({ id: "b", nextDueAt: NOW + 900_000 })
  const soon = automation({ id: "a", nextDueAt: NOW + 60_000 })
  const paused = automation({ id: "c", status: "paused" })
  const done = automation({ id: "d", status: "done" })
  const sorted = sortForQueue([done, paused, late, soon])
  assert.deepEqual(
    sorted.map((item) => item.id),
    ["a", "b", "c", "d"],
  )
})

test("matchesQuery busca nome, diretório, estado e resultado", () => {
  const item = automation()
  assert.equal(matchesQuery(item, ""), true)
  assert.equal(matchesQuery(item, "prs"), true)
  assert.equal(matchesQuery(item, "automacoes"), true)
  assert.equal(matchesQuery(item, "ativa"), true)
  assert.equal(matchesQuery(item, "falhou"), false)
  assert.equal(matchesQuery(item, "nada"), false)
})

test("countByStatus conta os três estados", () => {
  const counts = countByStatus([
    automation({ status: "active" }),
    automation({ status: "paused" }),
    automation({ status: "paused" }),
    automation({ status: "done" }),
  ])
  assert.deepEqual(counts, { active: 1, paused: 2, done: 1 })
})

test("parseTrigger aceita o formato do OpenCode e degrada sem quebrar", () => {
  assert.deepEqual(parseTrigger('{"type":"every","every":"10 minutes","tz":"UTC"}'), {
    type: "every",
    every: "10 minutes",
    tz: "UTC",
  })
  assert.equal(parseTrigger("{").type, "event")
  assert.equal(triggerLabel({ type: "cron", cron: "*/5 * * * *" }), "cron */5 * * * *")
})
