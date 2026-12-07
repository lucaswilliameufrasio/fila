/** As tools de leitura que o MCP do fila expõe. */
import type { McpTool } from "./mcp.ts"
import {
  type Automation,
  matchesQuery,
  relTime,
  type Snapshot,
  sortForQueue,
  triggerLabel,
} from "./model.ts"
import { findProblems, hasProblems } from "./watch.ts"

function iso(at: number | null): string | null {
  return at === null ? null : new Date(at).toISOString()
}

function summary(automation: Automation, now: number): Record<string, unknown> {
  return {
    id: automation.id,
    name: automation.name,
    status: automation.status,
    trigger: triggerLabel(automation.trigger),
    directory: automation.directory,
    nextDueAt: iso(automation.nextDueAt),
    nextIn: relTime(automation.nextDueAt, now),
    lastRunAt: iso(automation.lastRunAt),
    lastOutcome: automation.lastOutcome,
    runCount: automation.runCount,
    failures: automation.failures,
  }
}

function full(automation: Automation, now: number): Record<string, unknown> {
  return {
    ...summary(automation, now),
    tz: automation.tz,
    actionType: automation.actionType,
    createdAt: iso(automation.createdAt),
    expiresAt: iso(automation.expiresAt),
    lastOutput: automation.lastOutput,
  }
}

export function filaTools(load: () => Snapshot): McpTool[] {
  return [
    {
      name: "list_automations",
      description:
        "Lista as automações do OpenCode com estado, próxima execução e última saída. Ordena ativas primeiro.",
      readOnly: true,
      inputSchema: {
        type: "object",
        properties: {
          status: { type: "string", enum: ["active", "paused", "done"], description: "filtra pelo estado" },
          query: { type: "string", description: "busca no nome, diretório, estado e resultado" },
        },
        additionalProperties: false,
      },
      run: (args) => {
        const now = Date.now()
        const snapshot = load()
        const status = typeof args["status"] === "string" ? args["status"] : ""
        const query = typeof args["query"] === "string" ? args["query"] : ""
        const list = sortForQueue(
          snapshot.automations.filter(
            (automation) => (status === "" || automation.status === status) && matchesQuery(automation, query),
          ),
        )
        return {
          generatedAt: new Date(snapshot.generatedAt).toISOString(),
          snapshotAgeSeconds: Math.round((now - snapshot.generatedAt) / 1000),
          count: list.length,
          automations: list.map((automation) => summary(automation, now)),
        }
      },
    },
    {
      name: "get_problems",
      description:
        "O que precisa de atenção: automações que falharam, atrasadas e se o retrato está velho.",
      readOnly: true,
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      run: () => {
        const now = Date.now()
        const problems = findProblems(load(), now)
        return {
          ok: !hasProblems(problems),
          generatedAt: new Date(problems.generatedAt).toISOString(),
          snapshotAgeSeconds: problems.snapshotAgeSeconds,
          stale: problems.stale,
          failed: problems.failed.map((automation) => summary(automation, now)),
          overdue: problems.overdue.map((automation) => summary(automation, now)),
        }
      },
    },
    {
      name: "get_automation",
      description: "Devolve uma automação pelo id, inclusive o último output registrado.",
      readOnly: true,
      inputSchema: {
        type: "object",
        properties: { id: { type: "string", description: "id `aut_…`" } },
        required: ["id"],
        additionalProperties: false,
      },
      run: (args) => {
        const id = typeof args["id"] === "string" ? args["id"] : ""
        const snapshot = load()
        const found = snapshot.automations.find((automation) => automation.id === id)
        if (found === undefined) throw new Error(`automação "${id}" não encontrada no retrato`)
        return full(found, Date.now())
      },
    },
  ]
}
