// Builds a release's files on a Mac, for Apple silicon: a disk image, and the zip the app's updater
// installs from, signed, notarized, checked and tried, with their checksums. It uploads nothing.
// CLAUDE.md has the steps of a release.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'

// Not dist itself, where build:unpack puts an app that may be open.
const OUT = 'dist/release'
// The notarytool keychain profile. It holds the team's login, so Susun's does for Untai too.
const PROFILE = process.env.APPLE_KEYCHAIN_PROFILE ?? 'susun-notary'

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const app = `${OUT}/mac-arm64/Untai.app`
const image = `untai-${version}-arm64.dmg`
const zip = `untai-${version}-arm64.zip`
// The last two are what the updater reads.
const files = [image, zip, `${zip}.blockmap`, 'latest-mac.yml']

function run(command: string, ...args: string[]): void {
  const env = { ...process.env, APPLE_KEYCHAIN_PROFILE: PROFILE }
  execFileSync(command, args, { stdio: 'inherit', env })
}

if (execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' })) {
  console.error('There are uncommitted changes. A release is built from a commit.')
  process.exit(1)
}

// Leftovers of another build must not pass for this one's.
rmSync(OUT, { recursive: true, force: true })
run('pnpm', 'build')
// Signs both and notarizes the app, but not the image.
run('pnpm', 'exec', 'electron-builder', '--mac', '--publish=never', `-c.directories.output=${OUT}`)
run('xcrun', 'notarytool', 'submit', `${OUT}/${image}`, '--keychain-profile', PROFILE, '--wait')
run('xcrun', 'stapler', 'staple', `${OUT}/${image}`)

run('codesign', '--verify', '--deep', '--strict', app)
run('spctl', '--assess', '--type', 'execute', '-v', app)
run('xcrun', 'stapler', 'validate', app)
const primary = ['--context', 'context:primary-signature']
run('spctl', '--assess', '--type', 'open', ...primary, '-v', `${OUT}/${image}`)
run('xcrun', 'stapler', 'validate', `${OUT}/${image}`)
// Starts the app and uses it, out of sight.
run('pnpm', 'release:try')

const sums = files.map((file) => {
  const hash = createHash('sha256').update(readFileSync(`${OUT}/${file}`))
  return `${hash.digest('hex')}  ${file}\n`
})
writeFileSync(`${OUT}/SHA256SUMS.txt`, sums.join(''))
console.log(
  `Untai ${version} is ready. For the release, from ${OUT}: SHA256SUMS.txt ${files.join(' ')}`
)
