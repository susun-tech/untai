import { describe, expect, it } from 'vitest'
import { filesFor, foldersOn, type Machine } from './programs'

const windows: Machine = {
  platform: 'win32',
  env: {
    PATH: 'C:\\Windows\\System32;tools;C:\\Program Files\\nodejs',
    LOCALAPPDATA: 'D:\\Local',
    APPDATA: 'D:\\Roaming'
  },
  home: 'C:\\Users\\aisyah'
}
const mac: Machine = { platform: 'darwin', env: { PATH: '/usr/bin:bin:/bin' }, home: '/Users/a' }

describe('where commands are looked for', () => {
  it('is PATH, without relative folders, and then the usual places', () => {
    expect(foldersOn(mac)).toEqual([
      '/usr/bin',
      '/bin',
      '/Users/a/.local/bin',
      '/Users/a/go/bin',
      '/opt/homebrew/bin',
      '/usr/local/bin'
    ])
    expect(foldersOn(windows)).toEqual([
      'C:\\Windows\\System32',
      'C:\\Program Files\\nodejs',
      'C:\\Users\\aisyah\\.local\\bin',
      'C:\\Users\\aisyah\\go\\bin',
      'D:\\Local\\Programs\\bd',
      'D:\\Local\\Microsoft\\WinGet\\Links',
      'D:\\Local\\Microsoft\\WinGet\\Packages\\GasTownHall.Beads_Microsoft.Winget.Source_8wekyb3d8bbwe',
      'D:\\Roaming\\npm'
    ])
  })

  it('copes without PATH and Windows’ own variables', () => {
    expect(foldersOn({ ...windows, env: {} })).toContain(
      'C:\\Users\\aisyah\\AppData\\Local\\Programs\\bd'
    )
    expect(foldersOn({ ...mac, env: {} })[0]).toBe('/Users/a/.local/bin')
  })
})

describe('the files a command could be', () => {
  it('on Windows are programs, in the folder itself before npm’s package', () => {
    const files = filesFor('bd', windows, '@beads/bd/bin')
    expect(files.slice(0, 2)).toEqual([
      'C:\\Windows\\System32\\bd.exe',
      'C:\\Windows\\System32\\node_modules\\@beads\\bd\\bin\\bd.exe'
    ])
    expect(files).toContain('D:\\Roaming\\npm\\node_modules\\@beads\\bd\\bin\\bd.exe')
    expect(filesFor('git', windows)[1]).toBe('C:\\Program Files\\nodejs\\git.exe')
  })

  it('elsewhere are the command by its own name', () => {
    expect(filesFor('bd', mac, '@beads/bd/bin').slice(0, 2)).toEqual(['/usr/bin/bd', '/bin/bd'])
  })
})
