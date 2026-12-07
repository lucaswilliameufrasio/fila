import assert from "node:assert/strict"
import { test } from "node:test"

import type { Automation, Snapshot } from "../src/model.ts"
import { findProblems, formatProblems, hasProblems, problemsSignature, shouldNotify } from "../src/watch.ts"

const NOW = 1_795_000_000_000

function automation(overrides: Partial<Automation> = {}): Automation {
  return {
    id: "aut_1",
    name: "Fila de PRs",
    directory: "/x",
    status: "active",
    trigger: { type: "every", every: "10 minutes" },
    tz: "UTC",
    actionType: "prompt",
    nextDueAt: NOW + 60_000,
    lastRunAt: NOW - 60_000,
    lastOutcome: "fired",
    runCount: 3,
    failures: 0,
    lastOutput: "",
    expiresAt: null,
    createdAt: NOW - 86_400_000,
    ...overrides,
  }
}

function snapshot(...list: Automation[]): Snapshot {
  return { schema: 1, generatedAt: NOW - 60_000, source: "test", automations: list }
}

test("sem problema quando está tudo em dia", () => {
  const problems = findProblems(snapshot(automation()), NOW)
  assert.equal(hasProblems(problems), false)
  assert.deepEqual(formatProblems(problems, NOW), ["nada falhando, atrasado ou velho"])
})

test("acha falha, atraso e retrato velho", () => {
  const problems = findProblems(
    snapshot(
      automation({ id: "a", name: "Anomalias", lastOutcome: "failed" }),
      automation({ id: "b", name: "Feedback", nextDueAt: NOW - 20 * 60_000 }),
    ),
    NOW,
  )
  assert.equal(problems.failed.length, 1)
  assert.equal(problems.overdue.length, 1)
  assert.equal(problems.stale, false)
  const lines = formatProblems(problems, NOW)
  assert.match(lines.join("\n"), /falhou: Anomalias/)
  assert.match(lines.join("\n"), /atrasada: Feedback/)
})

test("retrato velho conta como problema", () => {
  const problems = findProblems({ ...snapshot(automation()), generatedAt: NOW - 40 * 60_000 }, NOW)
  assert.equal(problems.stale, true)
  assert.match(formatProblems(problems, NOW)[0] ?? "", /retrato parado/)
})

test("a assinatura muda quando muda o conjunto", () => {
  const failed = findProblems(snapshot(automation({ lastOutcome: "failed" })), NOW)
  const clean = findProblems(snapshot(automation()), NOW)
  assert.equal(problemsSignature(clean), "")
  assert.match(problemsSignature(failed), /failed:aut_1/)
})

test("não repete a mesma assinatura antes de 6h", () => {
  const previous = { signature: "failed:aut_1", notifiedAt: NOW - 3_600_000 }
  assert.equal(shouldNotify("failed:aut_1", previous, NOW), false)
  assert.equal(shouldNotify("failed:aut_1", previous, NOW + 5 * 3_600_000), true)
  assert.equal(shouldNotify("failed:aut_1", null, NOW), true)
  assert.equal(shouldNotify("", previous, NOW), false)
})
