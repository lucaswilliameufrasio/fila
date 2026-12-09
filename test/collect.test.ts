import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"

import { temporaryPath, writeAtomic } from "../src/collect.ts"

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "fila-collect-"))
}

test("cada execução escreve num temporário exclusivo", () => {
  const first = temporaryPath("/state/snapshot.json")
  const second = temporaryPath("/state/snapshot.json")
  assert.notEqual(first, second)
  assert.match(first, new RegExp(`/state/snapshot\\.json\\.${process.pid}\\.[0-9a-f-]+\\.tmp$`))
})

test("grava o retrato e não deixa temporário para trás", () => {
  const dir = tempDir()
  try {
    const target = join(dir, "snapshot.json")
    writeAtomic(target, '{"schema":1}\n')
    assert.equal(readFileSync(target, "utf8"), '{"schema":1}\n')
    assert.deepEqual(readdirSync(dir), ["snapshot.json"])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
