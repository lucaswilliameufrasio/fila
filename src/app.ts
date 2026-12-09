/**
 * A TUI: uma tabela das automações do OpenCode, lida de um retrato em JSON.
 * O `collect.ts` produz o retrato; esta tela nunca toca no banco.
 */
import {
  type AppOptions,
  center,
  type Frame,
  Input,
  type Key,
  matchesShortcut,
  paint,
  type Rect,
  ScrollArea,
  split,
  type StyleInput,
  Table,
  type TableColumn,
  type TableRow,
  text,
} from "tui"

import { type ActionKind, perform } from "./action.ts"

import {
  actionLabel,
  type Automation,
  clock,
  countByStatus,
  dueLabel,
  isOverdue,
  matchesQuery,
  outcomeLabel,
  relTime,
  type Snapshot,
  sortForQueue,
  statusGlyph,
  statusLabel,
  triggerLabel,
} from "./model.ts"

export interface FilaOptions {
  /** De onde vem o retrato. Pode lançar; a tela mantém o último bom. */
  load: () => Snapshot
  /** De quanto em quanto tempo reler o retrato, em ms. */
  refreshMs?: number
  now?: () => number
  onQuit?: () => void
  /** Executa uma ação; o padrão chama o shim `fila`. */
  action?: (kind: ActionKind, id: string) => Promise<boolean>
}

type Mode = "list" | "filter" | "detail"

const STATUS_WIDTH = 11
const OUTCOME_WIDTH = 8
const RUNS_WIDTH = 7
const LAST_WIDTH = 8
const DUE_WIDTH = 9

function pad(value: string, size: number): string {
  return value.length >= size ? value : value + " ".repeat(size - value.length)
}

function clip(value: string, size: number): string {
  return value.length <= size ? value : `${value.slice(0, Math.max(0, size - 1))}…`
}

function label(frame: Frame, x: number, y: number, value: string, width: number): number {
  return text(frame, x, y, pad(value, width), frame.theme.muted)
}

export function createFila(options: FilaOptions): AppOptions {
  const refreshMs = options.refreshMs ?? 2000
  const now = options.now ?? (() => Date.now())
  const onQuit = options.onQuit ?? (() => process.exit(0))
  const action = options.action ?? perform

  let snapshot: Snapshot | null = null
  let loadError = ""
  let loadedAt = 0

  let mode: Mode = "list"
  let cursor: string | null = null
  let detailId: string | null = null
  let query = ""
  let confirm: { kind: ActionKind; id: string; name: string } | null = null
  let status = ""
  let statusAt = 0

  let navigate: ((key: Key) => boolean) | null = null
  let scrollDetail: ((key: Key) => boolean) | null = null

  function refresh(): void {
    try {
      snapshot = options.load()
      loadError = ""
    } catch (error) {
      loadError = (error as Error).message
    }
    loadedAt = now()
  }

  refresh()

  function visible(): Automation[] {
    if (snapshot === null) return []
    return sortForQueue(snapshot.automations.filter((automation) => matchesQuery(automation, query)))
  }

  function openDetail(id: string | null): void {
    if (id === null) return
    detailId = id
    mode = "detail"
  }

  function selected(): Automation | null {
    const list = visible()
    if (mode === "detail") return list.find((automation) => automation.id === detailId) ?? null
    return list.find((automation) => automation.id === cursor) ?? null
  }

  function verbLabel(kind: ActionKind): string {
    if (kind === "pause") return "pausar"
    if (kind === "resume") return "retomar"
    return "rodar agora"
  }

  function openConfirm(kind: ActionKind): void {
    const automation = selected()
    if (automation === null) return
    confirm = { kind, id: automation.id, name: automation.name }
  }

  function drawConfirm(frame: Frame): void {
    if (confirm === null) return
    const box = center(frame.rect, Math.min(72, frame.rect.columns - 4), 3)
    paint(frame, box, { bg: "#1d2021" })
    const title = `${verbLabel(confirm.kind)} "${confirm.name}"?`
    const subtitle = "enter confirma · esc cancela"
    text(
      frame,
      box.x + Math.max(0, Math.floor((box.columns - title.length) / 2)),
      box.y,
      title,
      { fg: "#fabd2f", bg: "#1d2021", bold: true },
    )
    text(
      frame,
      box.x + Math.max(0, Math.floor((box.columns - subtitle.length) / 2)),
      box.y + 1,
      subtitle,
      { fg: "#d5c4a1", bg: "#1d2021" },
    )
  }

  function drawHeader(frame: Frame, list: Automation[]): void {
    const left = 1
    const right = frame.rect.columns - 2
    let x = text(frame, left, 0, "fila", frame.theme.heading, frame.rect)
    x = text(frame, x, 0, " · automações do opencode", frame.theme.muted, frame.rect)

    const segments: Array<{ text: string; style: StyleInput }> = []
    if (snapshot !== null) {
      const counts = countByStatus(snapshot.automations)
      const age = now() - snapshot.generatedAt
      segments.push({
        text: `retrato ${relTime(snapshot.generatedAt, now())}`,
        style: age > 120_000 ? frame.theme.destructive : frame.theme.muted,
      })
      segments.push({
        text: `${counts.active} ativas · ${counts.paused} pausadas · ${counts.done} concluídas`,
        style: frame.theme.muted,
      })
    } else {
      segments.push({ text: "sem retrato", style: frame.theme.destructive })
    }

    // Da direita para a esquerda, e só o que couber depois do título.
    let cursor = right
    for (let index = segments.length - 1; index >= 0; index--) {
      const segment = segments[index]
      if (!segment) continue
      const at = cursor - segment.text.length
      if (at <= x + 1) break
      text(frame, at, 0, segment.text, segment.style, frame.rect)
      cursor = at - 3
    }

    if (mode === "filter" || query !== "") {
      const labelText = `filtro: ${query === "" ? "(digite)" : query}`
      text(frame, left, 1, labelText, query === "" ? frame.theme.muted : frame.theme.primary)
    } else if (loadError !== "") {
      text(frame, left, 1, `erro ao ler o retrato: ${loadError}`, frame.theme.destructive, frame.rect)
    } else {
      const overdue = list.filter((automation) => isOverdue(automation, now())).length
      if (overdue > 0) {
        text(frame, left, 1, `${overdue} atrasada${overdue === 1 ? "" : "s"}`, frame.theme.destructive)
      }
    }
  }

  function drawFilter(frame: Frame): void {
    const rect: Rect = { x: 1, y: 1, columns: frame.rect.columns - 2, rows: 1 }
    Input.Root(
      frame,
      {
        id: "filtro",
        label: "Filtro",
        value: query,
        placeholder: "filtrar por nome, diretório, estado…",
        onValueChange: (value) => {
          query = value
        },
        onSubmit: () => {
          mode = "list"
        },
      },
      (root) => Input.Field(root, rect),
    )
    // O foco segue o primeiro desenhado; a tabela já ocupava o foco, então devolvemos ao campo.
    const field = frame.focusables.find((focusable) => focusable.id.startsWith("filtro/"))
    if (field) frame.focused = field.id
  }

  function drawList(frame: Frame, list: Automation[], rect: Rect): void {
    if (list.length === 0) {
      text(frame, 2, 2, "Nenhuma automação casa com o filtro.", frame.theme.muted)
      return
    }

    if (cursor === null || !list.some((automation) => automation.id === cursor)) {
      cursor = list[0]?.id ?? null
    }

    const narrow = frame.rect.columns < 84
    const columns: TableColumn[] = [
      { label: "estado", width: STATUS_WIDTH },
      { label: "automação" },
      { label: "última", width: OUTCOME_WIDTH },
    ]
    if (!narrow) columns.push({ label: "rodadas", width: RUNS_WIDTH, align: "right" })
    columns.push({ label: "rodou", width: LAST_WIDTH, align: "right" })
    columns.push({ label: "próxima", width: DUE_WIDTH, align: "right" })

    const rows: TableRow[] = list.map((automation) => {
      const cells = [
        `${statusGlyph(automation.status)} ${statusLabel(automation.status)}`,
        clip(automation.name, Math.max(12, frame.rect.columns - 60)),
        outcomeLabel(automation.lastOutcome),
      ]
      if (!narrow) cells.push(String(automation.runCount))
      cells.push(relTime(automation.lastRunAt, now()))
      cells.push(dueLabel(automation, now()))
      return { value: automation.id, cells }
    })

    Table.Root(
      frame,
      {
        id: "fila",
        label: "Automações",
        columns,
        rows,
        value: "",
        highlighted: cursor ?? undefined,
        loop: false,
        onHighlight: (value) => {
          cursor = value
        },
        onValueChange: (value) => {
          frame.redraw()
          openDetail(value)
        },
      },
      (root) => {
        navigate = root.api.navigate
        Table.Content(root, rect)
      },
    )
  }

  function drawDetail(frame: Frame, automation: Automation, rect: Rect): void {
    const widths = 11
    let y = rect.y

    text(frame, rect.x, y, automation.name, frame.theme.heading, rect)
    y += 1
    text(frame, rect.x, y, "─".repeat(Math.max(0, rect.columns)), frame.theme.muted, rect)
    y += 2

    const field = (name: string, value: string): void => {
      label(frame, rect.x, y, name, widths)
      text(frame, rect.x + widths, y, value, undefined, rect)
      y += 1
    }

    field("estado", `${statusGlyph(automation.status)} ${statusLabel(automation.status)}`)
    field("gatilho", `${triggerLabel(automation.trigger)} (${automation.tz})`)
    field("próxima", automation.nextDueAt === null ? "—" : `${dueLabel(automation, now())} · ${clock(automation.nextDueAt, now())}`)
    field(
      "última",
      automation.lastRunAt === null
        ? "—"
        : `${outcomeLabel(automation.lastOutcome)} · ${relTime(automation.lastRunAt, now())} · ${clock(automation.lastRunAt, now())}`,
    )
    field("rodadas", `${automation.runCount} · falhas ${automation.failures}`)
    field("ação", actionLabel(automation.actionType))
    field("diretório", automation.directory)
    field("id", automation.id)
    y += 1

    text(frame, rect.x, y, "último output", frame.theme.muted, rect)
    y += 1

    const lines =
      automation.lastOutput.trim() === ""
        ? ["(sem saída registrada)"]
        : automation.lastOutput.split("\n")
    const outputRect: Rect = {
      x: rect.x,
      y,
      columns: rect.columns,
      rows: Math.max(1, rect.y + rect.rows - y),
    }
    ScrollArea.Root(
      frame,
      { id: "output", label: "Último output", lines },
      (area) => {
        scrollDetail = area.api.scroll
        ScrollArea.Viewport(area, outputRect)
      },
    )
  }

  function drawFooter(frame: Frame): void {
    const y = frame.rect.rows - 1
    const hint = (key: string, what: string, x: number): number => {
      const next = text(frame, x, y, key, frame.theme.muted)
      return text(frame, next, y, ` ${what}  `, frame.theme.muted)
    }

    let x = 1
    if (mode === "detail") {
      x = hint("↑↓", "rolar", x)
      x = hint("esc", "voltar", x)
      x = hint("ctrl+c", "sair", x)
    } else if (mode === "filter") {
      x = hint("enter", "aplicar", x)
      x = hint("esc", "limpar", x)
      x = hint("↑↓", "escolher", x)
    } else {
      x = hint("↑↓", "escolher", x)
      x = hint("enter", "detalhes", x)
      x = hint("/", "filtrar", x)
      x = hint("ctrl+t", "pausar", x)
      x = hint("ctrl+o", "rodar", x)
      x = hint("r", "recarregar", x)
      x = hint("ctrl+c", "sair", x)
    }

    const total = snapshot === null ? "0" : String(visible().length)
    if (frame.rect.columns - total.length - 1 > x) {
      text(frame, frame.rect.columns - total.length - 1, y, total, frame.theme.muted)
    }
  }

  return {
    view: (frame) => {
      if (now() - loadedAt >= refreshMs) refresh()

      const list = visible()
      drawHeader(frame, list)

      if (mode === "filter") {
        drawFilter(frame)
      } else if (query !== "") {
        text(frame, 1, 1, `filtro: ${query}`, frame.theme.primary)
      }

      const [content] = split(
        { x: 0, y: 2, columns: frame.rect.columns, rows: frame.rect.rows - 3 },
        "rows",
        [-1],
      )
      const insetContent: Rect = {
        x: 1,
        y: content?.y ?? 2,
        columns: frame.rect.columns - 2,
        rows: content?.rows ?? frame.rect.rows - 3,
      }

      if (confirm === null) {
      if (mode === "detail") {
        const found = list.find((automation) => automation.id === detailId) ?? null
        if (found === null) {
          mode = "list"
        } else {
          drawDetail(frame, found, insetContent)
        }
      }
      if (mode !== "detail") {
        if (snapshot === null) {
          text(
            frame,
            2,
            3,
            "Sem retrato. Rode `npm run collect` no repo do fila e aperte r.",
            frame.theme.destructive,
          )
        } else {
          drawList(frame, list, insetContent)
        }
      }

      }
      if (status !== "" && now() - statusAt < 6000) {
        text(frame, 1, 1, status, frame.theme.primary, frame.rect)
      }
      drawConfirm(frame)
      drawFooter(frame)
    },

    keys: (key, frame) => {
      if (matchesShortcut(key, "ctrl+c")) {
        onQuit()
        return true
      }

      if (confirm !== null) {
        if (matchesShortcut(key, "escape")) {
          confirm = null
          return true
        }
        if (matchesShortcut(key, "enter")) {
          const pending = confirm
          confirm = null
          status = `${verbLabel(pending.kind)}…`
          statusAt = now()
          void action(pending.kind, pending.id).then(
            (ok) => {
              status = ok ? `${verbLabel(pending.kind)} ok` : `${verbLabel(pending.kind)} falhou`
              statusAt = now()
              refresh()
              frame.redraw()
            },
            () => {
              status = `${verbLabel(pending.kind)} falhou`
              statusAt = now()
              frame.redraw()
            },
          )
          return true
        }
        return true
      }

      if (mode === "detail") {
        if (matchesShortcut(key, "escape") || matchesShortcut(key, "enter")) {
          mode = "list"
          return true
        }
        if (matchesShortcut(key, "ctrl+t")) {
          const automation = selected()
          if (automation !== null && automation.status !== "done") {
            openConfirm(automation.status === "active" ? "pause" : "resume")
          }
          return true
        }
        if (matchesShortcut(key, "ctrl+o")) {
          if (selected() !== null) openConfirm("run")
          return true
        }
        return scrollDetail?.(key) ?? false
      }

      if (mode === "filter") {
        if (matchesShortcut(key, "escape")) {
          query = ""
          mode = "list"
          return true
        }
        if (matchesShortcut(key, "enter")) {
          mode = "list"
          return true
        }
        if (matchesShortcut(key, "up") || matchesShortcut(key, "down")) {
          return navigate?.(key) ?? false
        }
        return false
      }

      if (matchesShortcut(key, "q")) {
        onQuit()
        return true
      }
      if (matchesShortcut(key, "escape") && query !== "") {
        query = ""
        return true
      }
      if (matchesShortcut(key, "ctrl+t")) {
        const automation = selected()
        if (automation !== null && automation.status !== "done") {
          openConfirm(automation.status === "active" ? "pause" : "resume")
        }
        return true
      }
      if (matchesShortcut(key, "ctrl+o")) {
        if (selected() !== null) openConfirm("run")
        return true
      }
      if (matchesShortcut(key, "enter")) {
        openDetail(cursor)
        return true
      }
      if (matchesShortcut(key, "/")) {
        mode = "filter"
        return true
      }
      if (matchesShortcut(key, "r")) {
        refresh()
        return true
      }
      if (matchesShortcut(key, "up") || matchesShortcut(key, "down")) {
        return navigate?.(key) ?? false
      }
      return false
    },
  }
}
