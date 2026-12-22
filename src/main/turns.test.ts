import { expect, it } from 'vitest'
import { inTurn, sharing } from './turns'

it('runs a project’s calls one at a time, with writes before the reads still waiting', async () => {
  const log: string[] = []
  const call = (name: string) => async (): Promise<string> => {
    log.push(name)
    await new Promise((done) => setTimeout(done, 1))
    log.push(`${name} done`)
    return name
  }
  const all = [
    inTurn('a', 'read', call('read 1')),
    inTurn('a', 'read', call('read 2')),
    inTurn('a', 'write', call('write 1')),
    inTurn('a', 'write', call('write 2'))
  ]
  expect(await Promise.all(all)).toEqual(['read 1', 'read 2', 'write 1', 'write 2'])
  expect(log).toEqual(
    ['read 1', 'write 1', 'write 2', 'read 2'].flatMap((name) => [name, `${name} done`])
  )
})

it('carries on after a call that fails, and does not hold up another project', async () => {
  const never = new Promise<string>(() => {})
  void inTurn('stuck', 'write', () => never)
  const failed = inTurn('b', 'write', () => Promise.reject(new Error('no')))
  const next = inTurn('b', 'read', () => Promise.resolve('yes'))
  await expect(failed).rejects.toThrow('no')
  expect(await next).toBe('yes')
})

it('shares one more run among all who ask while one is running', async () => {
  let runs = 0
  const ask = sharing(async () => {
    const run = ++runs
    await new Promise((done) => setTimeout(done, 1))
    if (run === 1) throw new Error('first')
    return run
  })
  const first = ask('a')
  const rest = [ask('a'), ask('a'), ask('a')]
  await expect(first).rejects.toThrow('first')
  expect(await Promise.all(rest)).toEqual([2, 2, 2])
  expect(await ask('a')).toBe(3)
  expect(runs).toBe(3)
})
