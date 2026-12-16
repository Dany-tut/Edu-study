import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { archivedInstallerPaths, copyVercelPublicFiles, verifyArchivedInstallerOutput } from './archivedInstallerPolicy.mjs'

test('unrelated redirects neither exclude files nor change archive validation', t => {
  const fixture = mkdtempSync(join(tmpdir(), 'iskra-archive-policy-'))
  t.after(() => rmSync(fixture, { recursive: true, force: true }))
  const publicDirectory = join(fixture, 'public')
  const outputDirectory = join(fixture, 'dist')
  mkdirSync(join(publicDirectory, 'downloads'), { recursive: true })

  assert.equal(archivedInstallerPaths.length, 10)
  const currentDmg = '/downloads/Iskra-Transcription-Mac-v1.0.13.dmg'
  const stableZip = '/downloads/iskra-transcription-mac.zip'
  const ordinaryFile = '/downloads/readme.pdf'
  const fileBody = 'fixture'
  for (const source of [...archivedInstallerPaths, currentDmg, stableZip, ordinaryFile]) {
    writeFileSync(join(publicDirectory, source), fileBody)
  }
  writeFileSync(join(publicDirectory, 'downloads/transcription-mac-latest.json'), JSON.stringify({ url: currentDmg }))
  copyVercelPublicFiles(publicDirectory, outputDirectory)

  for (const source of archivedInstallerPaths) {
    assert(existsSync(join(publicDirectory, source)), source + ' must stay at its source')
    assert(!existsSync(join(outputDirectory, source)), source + ' must be excluded')
  }
  for (const source of [currentDmg, stableZip, ordinaryFile]) {
    assert.equal(readFileSync(join(outputDirectory, source), 'utf8'), fileBody)
  }
  const { redirects } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
  const expectedBytes = archivedInstallerPaths.length * Buffer.byteLength(fileBody)
  const ordinaryRedirect = { source: ordinaryFile, destination: '/help', permanent: true }
  assert.equal(verifyArchivedInstallerOutput({ redirects, publicDirectory, outputDirectory }), expectedBytes)
  assert.equal(verifyArchivedInstallerOutput({
    redirects: [ordinaryRedirect, ...redirects],
    publicDirectory,
    outputDirectory,
  }), expectedBytes)

  const archiveSource = archivedInstallerPaths[0]
  assert.throws(() => verifyArchivedInstallerOutput({
    redirects: redirects.filter(redirect => redirect.source !== archiveSource),
    publicDirectory,
    outputDirectory,
  }), /Expected one archive redirect/)
  writeFileSync(join(outputDirectory, archiveSource), fileBody)
  assert.throws(() => verifyArchivedInstallerOutput({ redirects, publicDirectory, outputDirectory }), /Archived binary still present/)
})
