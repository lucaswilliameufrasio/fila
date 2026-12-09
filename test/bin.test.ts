import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { statSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

const wrapper = fileURLToPath(new URL("../bin/fila", import.meta.url))

test("bin/fila existe, é executável e tem sintaxe de shell válida", () => {
  assert.notEqual(statSync(wrapper).mode & 0o100, 0)
  execFileSync("sh", ["-n", wrapper])
})

test("bin/fila repassa argumentos para a CLI", () => {
  const output = execFileSync("sh", [wrapper, "--help"], { encoding: "utf8" })
  assert.match(output, /fila pause\|resume\|run <id>/)
})
