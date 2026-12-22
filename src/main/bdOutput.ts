import type { BeadChange } from '@shared/types'

export const MIN_BD = '1.4.0'

export function parseVersion(output: string): string | null {
  return /\b(\d+\.\d+\.\d+)\b/.exec(output)?.[1] ?? null
}

export function isAtLeast(version: string, min: string): boolean {
  const a = version.split('.').map(Number)
  const b = min.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i]
  return true
}

// With --json, bd reports most failures as an object on stdout and prints the rest to stderr.
export function failureMessage(stdout: string, stderr: string): string {
  try {
    const parsed = JSON.parse(stdout) as { message?: unknown; error?: unknown }
    if (typeof parsed.message === 'string') return parsed.message
    if (typeof parsed.error === 'string') return parsed.error
  } catch {
    // Not JSON: stderr has it.
  }
  return stderr.trim().replace(/^Error:\s*/, '') || stdout.trim() || 'bd failed without saying why.'
}

const ID = /^[A-Za-z0-9][\w.-]*$/

// Refuses anything bd could read as a flag.
export function checkedId(id: string): string {
  if (!ID.test(id)) throw new Error(`Not a bead id: ${id}`)
  return id
}

// Any name, on one line.
const ASSIGNEE = /^\P{Cc}{0,200}$/u

const STATUS = /^[a-z0-9][a-z0-9_-]*$/i

// Checked here as well as by its type: it comes from the renderer, and must not name another flag.
export function changeFlag({ field, value }: BeadChange): string {
  if (field === 'status' && typeof value === 'string' && STATUS.test(value))
    return `--status=${value}`
  if (field === 'priority' && Number.isInteger(value) && value >= 0 && value <= 4)
    return `--priority=${value}`
  if (field === 'assignee' && typeof value === 'string' && ASSIGNEE.test(value))
    return `--assignee=${value}`
  throw new Error('Not a change Untai can make.')
}
