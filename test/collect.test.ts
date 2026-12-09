import assert from "node:assert/strict"
import { chmodSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs"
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

test("retrato e diretório ficam privados, mesmo com umask 022", () => {
  const dir = tempDir()
  try {
    const target = join(dir, "fila", "snapshot.json")
    writeAtomic(target, "{}\n")
    assert.equal(statSync(target).mode & 0o777, 0o600)
    assert.equal(statSync(join(dir, "fila")).mode & 0o777, 0o700)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test("retrato existente com permissão larga é substituído por um privado", () => {
  const dir = tempDir()
  try {
    const target = join(dir, "snapshot.json")
    writeAtomic(target, "um\n")
    chmodSync(target, 0o644)
    writeAtomic(target, "dois\n")
    assert.equal(readFileSync(target, "utf8"), "dois\n")
    assert.equal(statSync(target).mode & 0o777, 0o600)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
