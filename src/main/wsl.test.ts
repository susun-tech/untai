import { describe, expect, it } from 'vitest'
import { dataIn } from './watch'
import { folderAt, placeOf, shellEnv, withoutWarnings } from './wsl'

describe('a folder in WSL', () => {
  it('is known by either of the names Windows gives them', () => {
    expect(placeOf('\\\\wsl.localhost\\Ubuntu-24.04\\home\\aisyah\\app')).toEqual({
      distro: 'Ubuntu-24.04',
      root: '\\\\wsl.localhost\\Ubuntu-24.04',
      path: '/home/aisyah/app'
    })
    expect(placeOf('\\\\WSL$\\Debian\\srv\\app\\')?.path).toBe('/srv/app')
    expect(placeOf('//wsl$/Debian/srv/my app')?.path).toBe('/srv/my app')
    expect(placeOf('\\\\wsl$\\Debian')?.path).toBe('/')
  })

  it('is no other folder', () => {
    for (const folder of [
      'C:\\Users\\aisyah\\app',
      '\\\\server\\share\\app',
      '\\\\wsl.localhost',
      '\\\\wsl.localhost\\-e\\home',
      '\\\\wsl.localhost.example\\Ubuntu\\home',
      '/home/aisyah/app',
      '/Users/aisyah/wsl$/app'
    ])
      expect(placeOf(folder)).toBeNull()
  })

  it('goes back to the name Windows has for it', () => {
    const folder = '\\\\wsl$\\Debian\\srv\\my app'
    const place = placeOf(folder)!
    expect(folderAt(place, place.path)).toBe(folder)
  })
})

describe('what a shell in there sets', () => {
  const block = (...lines: string[]): string =>
    ['', '--untai--', ...lines, '--untai--', ''].join('\n')

  it('is read past what it says when it starts', () => {
    const own = block('PATH=/home/a/.nvm/bin:/usr/bin', 'HOME=/home/a', 'BEADS_ACTOR=A = B')
    expect(shellEnv(`Welcome\nPATH=no\n${own}bye\n${block('PATH=/usr/bin')}`)).toEqual({
      PATH: '/home/a/.nvm/bin:/usr/bin',
      HOME: '/home/a',
      BEADS_ACTOR: 'A = B'
    })
  })

  it('is what is set without one, if that shell never gets there', () => {
    expect(shellEnv(`Welcome\n${block('PATH=/usr/bin')}`)).toEqual({ PATH: '/usr/bin' })
    expect(shellEnv('There is no distribution with the supplied name.')).toEqual({})
  })
})

it('leaves out what WSL says of itself', () => {
  expect(withoutWarnings('wsl: A proxy was found\r\nError: no such bead\nwsl: Again')).toBe(
    'Error: no such bead\n'
  )
})

it('goes by the data, and by bd’s own note only when the data isn’t there', () => {
  const note = '2026-12-30 09:00:00.1 +0000'
  expect(dataIn(`123 456 ${note}`)).toBe('123 456')
  expect(dataIn(`4294967295 0 ${note}`)).toBe(note)
  expect(dataIn('4294967295 0 ')).toBe('')
})
