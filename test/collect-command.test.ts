import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { test } from "node:test"

import { fileLoader } from "../src/paths.ts"

const NOW = 1_795_000_000_000

function database(dir: string): string {
  const path = join(dir, "opencode.db")
  const db = new DatabaseSync(path)
  db.exec(`
    create table automation (
      id text primary key,
      name text not null,
      directory text not null,
      status text not null,
      trigger text not null,
      tz text not null,
      action text not null,
      next_due_at integer,
      last_run_at integer,
      last_outcome text,
      run_count integer not null,
      failures integer not null,
      last_output text,
      expires_at integer,
      time_created integer not null
    )
  `)
  db.prepare(
    `insert into automation
      (id, name, directory, status, trigger, tz, action, next_due_at, last_run_at,
       last_outcome, run_count, failures, last_output, expires_at, time_created)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    "aut_1",
    "Fila de PRs",
    "/home/u/projects",
    "active",
    '{"type":"every","every":"10 minutes"}',
    "UTC",
    '{"type":"prompt","prompt":"x"}',
    NOW + 60_000,
    NOW - 60_000,
    "fired",
    3,
    0,
    "publicou",
    null,
    NOW - 86_400_000,
  )
  db.close()
  return path
}

test("fila collect grava o retrato a partir do banco", () => {
  const dir = mkdtempSync(join(tmpdir(), "fila-collect-cmd-"))
  try {
    const db = database(dir)
    const snapshot = join(dir, "state", "snapshot.json")
    const output = execFileSync(process.execPath, ["src/main.ts", "collect"], {
      encoding: "utf8",
      env: { ...process.env, FILA_DB: db, FILA_SNAPSHOT: snapshot },
    })
    assert.match(output, /1 automações \(1 ativas, 0 pausadas, 0 concluídas\)/)
    const parsed = JSON.parse(readFileSync(snapshot, "utf8")) as { automations: Array<{ id: string }> }
    assert.deepEqual(parsed.automations.map((automation) => automation.id), ["aut_1"])
    assert.equal(statSync(snapshot).mode & 0o777, 0o600)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("a mensagem de retrato ausente aponta para um comando que existe", () => {
  const dir = mkdtempSync(join(tmpdir(), "fila-collect-cmd-"))
  try {
    const load = fileLoader(join(dir, "nao-existe.json"))
    assert.throws(load, /fila collect/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
