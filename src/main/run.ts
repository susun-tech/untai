import { execFile } from 'child_process'

export interface Output {
  code: number
  stdout: string
  stderr: string
}

interface Options {
  cwd?: string
  env?: NodeJS.ProcessEnv
  // In milliseconds, or 0 for none.
  timeout: number
  // What it says when that has passed.
  late: string
  input?: string
}

// Runs a program and gathers what it says, whatever its exit code.
export function runProgram(
  file: string,
  args: string[],
  { cwd, env, timeout, late, input = '' }: Options
): Promise<Output> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      file,
      args,
      { cwd, env, maxBuffer: 256 * 1024 * 1024, timeout, windowsHide: true },
      (error, stdout, stderr) => {
        if (!error) resolve({ code: 0, stdout, stderr })
        else if (error.killed) reject(new Error(late))
        else resolve({ code: typeof error.code === 'number' ? error.code : 1, stdout, stderr })
      }
    )
    // It may exit without reading it, which would otherwise be an uncaught EPIPE.
    child.stdin?.on('error', () => {})
    child.stdin?.end(input)
  })
}
