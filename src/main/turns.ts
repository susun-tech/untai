type Turn = () => Promise<void>

interface Line {
  busy: boolean
  writes: Turn[]
  reads: Turn[]
}

const lines = new Map<string, Line>()

// An embedded database takes one process at a time, so each project's calls wait their turn. A
// write goes before any read still waiting: with something else busy in the database each read can
// take seconds, and the board reads everything back after a change.
export function inTurn<T>(
  project: string,
  kind: 'write' | 'read',
  run: () => Promise<T>
): Promise<T> {
  const line = lines.get(project) ?? { busy: false, writes: [], reads: [] }
  lines.set(project, line)
  return new Promise<T>((resolve, reject) => {
    line[`${kind}s`].push(() => run().then(resolve, reject))
    void take(line)
  })
}

async function take(line: Line): Promise<void> {
  if (line.busy) return
  line.busy = true
  for (let turn; (turn = line.writes.shift() ?? line.reads.shift());) await turn()
  line.busy = false
}

interface Shared {
  running: Promise<unknown>
  next?: Promise<unknown>
}

// For something asked for again and again: while one runs, everyone who asks shares the one after
// it. It starts after they asked, so it has seen whatever made them ask.
export function sharing<T>(run: (project: string) => Promise<T>): (project: string) => Promise<T> {
  const all = new Map<string, Shared>()
  const start = (project: string): Promise<T> => {
    const running = run(project)
    const shared: Shared = { running }
    all.set(project, shared)
    const over = (): void => {
      if (!shared.next) all.delete(project)
    }
    running.then(over, over)
    return running
  }
  return (project) => {
    const shared = all.get(project)
    if (!shared) return start(project)
    const again = (): Promise<T> => start(project)
    return (shared.next ??= shared.running.then(again, again)) as Promise<T>
  }
}
