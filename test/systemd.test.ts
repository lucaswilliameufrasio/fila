import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { test } from "node:test"

const unit = readFileSync(fileURLToPath(new URL("../systemd/fila-watch.service", import.meta.url)), "utf8")

test("exit 1 do watchdog (problema detectado) não marca o serviço como falho", () => {
  assert.match(unit, /^SuccessExitStatus=1$/m)
})
