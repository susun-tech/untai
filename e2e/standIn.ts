import { execFileSync } from 'node:child_process'
import { rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

// A shell script in the place of a command: the file to run. Windows starts only programs, so there
// it gets a small one beside it, which hands its arguments to the script in the shell Git comes with.
export function standIn(dir: string, name: string, script: string): string {
  const file = join(dir, name)
  writeFileSync(file, `#!/bin/sh\n${script}\n`, { mode: 0o755 })
  if (process.platform !== 'win32') return file
  const git = execFileSync('git', ['--exec-path'], { encoding: 'utf8' }).trim()
  const source = `${file}.cs`
  writeFileSync(source, program(resolve(git, '../../../bin/sh.exe'), file))
  // The compiler that is part of Windows.
  const compiler = 'Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe'
  execFileSync(join(process.env.SystemRoot!, compiler), ['-nologo', `-out:${file}.exe`, source])
  rmSync(source)
  return `${file}.exe`
}

// The arguments are passed on as they were written: Windows gives a program one line of text.
const program = (shell: string, script: string): string => `
using System;
using System.Diagnostics;

class StandIn {
  static int Main() {
    string line = Environment.CommandLine;
    bool quoted = false;
    int end = 0;
    for (; end < line.Length && (quoted || line[end] != ' '); end++)
      if (line[end] == '"') quoted = !quoted;
    ProcessStartInfo start = new ProcessStartInfo(@"${shell}", "\\"" + @"${script}" + "\\"" + line.Substring(end));
    start.UseShellExecute = false;
    using (Process shell = Process.Start(start)) {
      shell.WaitForExit();
      return shell.ExitCode;
    }
  }
}
`
