import assert from 'node:assert/strict'
import { cpSync, existsSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export const archivedInstallerPaths = Object.freeze([
  '/downloads/Iskra-Transcription-Mac-v1.0.10.dmg',
  '/downloads/Iskra-Transcription-Mac-v1.0.11.dmg',
  '/downloads/Iskra-Transcription-Mac-v1.0.12.dmg',
  '/downloads/Iskra-Transcription-Mac-v1.0.4.zip',
  '/downloads/Iskra-Transcription-Mac-v1.0.5.dmg',
  '/downloads/Iskra-Transcription-Mac-v1.0.5.zip',
  '/downloads/Iskra-Transcription-Mac-v1.0.6.dmg',
  '/downloads/Iskra-Transcription-Mac-v1.0.7.dmg',
  '/downloads/Iskra-Transcription-Mac-v1.0.8.dmg',
  '/downloads/Iskra-Transcription-Mac-v1.0.9.dmg',
])

const excludedPaths = new Set(archivedInstallerPaths)

export function copyVercelPublicFiles(publicDirectory, stagingDirectory) {
  cpSync(publicDirectory, stagingDirectory, {
    recursive: true,
    filter: source => !excludedPaths.has('/' + relative(publicDirectory, source).split(sep).join('/')),
  })
}

export function verifyArchivedInstallerOutput({ redirects, publicDirectory, outputDirectory }) {
  let excludedBytes = 0
  for (const source of archivedInstallerPaths) {
    const matches = redirects.filter(redirect => redirect.source === source)
    assert.equal(matches.length, 1, 'Expected one archive redirect: ' + source)
    assert.equal(matches[0].destination, 'https://iskra-study.ru' + source)
    assert.equal(matches[0].permanent, false, 'Expected a temporary archive redirect: ' + source)
    assert(!existsSync(join(outputDirectory, source)), 'Archived binary still present in dist: ' + source)
    excludedBytes += statSync(join(publicDirectory, source)).size
  }
  const manifestPath = 'downloads/transcription-mac-latest.json'
  const { url } = JSON.parse(readFileSync(join(outputDirectory, manifestPath), 'utf8'))
  assert(statSync(join(outputDirectory, url)).size > 0)
  assert(statSync(join(outputDirectory, 'downloads/iskra-transcription-mac.zip')).size > 0)
  return excludedBytes
}
