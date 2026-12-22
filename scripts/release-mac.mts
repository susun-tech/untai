// Builds a release's disk image on a Mac, for Apple silicon: signed, notarized, stapled and
// checked, with its checksum. It uploads nothing. To release:
//   1. Set the version in package.json, commit, and run `pnpm test:e2e`.
//   2. Run `pnpm release:mac`, then open the app in dist/release/mac-arm64 and try it.
//   3. Tag the commit v<version>, push both, and put the two files it names on a GitHub release.
// Homebrew's cask (susun-tech/homebrew-tap) reads both from there.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'

// Not dist itself, where build:unpack puts an app that may be open.
const OUT = 'dist/release'
// The notarytool keychain profile. It holds the team's login, so Susun's does for Untai too.
const PROFILE = process.env.APPLE_KEYCHAIN_PROFILE ?? 'susun-notary'

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string }
const app = `${OUT}/mac-arm64/Untai.app`
const name = `untai-${version}-arm64.dmg`
const image = `${OUT}/${name}`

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
run('xcrun', 'notarytool', 'submit', image, '--keychain-profile', PROFILE, '--wait')
run('xcrun', 'stapler', 'staple', image)

run('codesign', '--verify', '--deep', '--strict', app)
run('spctl', '--assess', '--type', 'execute', '-v', app)
run('xcrun', 'stapler', 'validate', app)
const primary = ['--context', 'context:primary-signature']
run('spctl', '--assess', '--type', 'open', ...primary, '-v', image)
run('xcrun', 'stapler', 'validate', image)

const hash = createHash('sha256').update(readFileSync(image)).digest('hex')
writeFileSync(`${OUT}/SHA256SUMS.txt`, `${hash}  ${name}\n`)
console.log(`Untai ${version} is ready: ${image} and ${OUT}/SHA256SUMS.txt`)
