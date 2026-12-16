import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'

if (process.env.VERCEL === '1') {
  const { redirects } = JSON.parse(readFileSync('vercel.json', 'utf8'))
  let excludedBytes = 0
  for (const { source, destination } of redirects) {
    assert.equal(destination, 'https://iskra-study.ru' + source)
    assert(!existsSync('dist' + source), 'Archived binary still present in dist: ' + source)
    excludedBytes += statSync('public' + source).size
  }
  const manifestPath = '/downloads/transcription-mac-latest.json'
  const { url } = JSON.parse(readFileSync('dist' + manifestPath, 'utf8'))
  assert(statSync('dist' + url).size > 0)
  assert(statSync('dist/downloads/iskra-transcription-mac.zip').size > 0)
  console.log(`Archived installers excluded from Vercel dist: ${redirects.length} files, ${excludedBytes} bytes`)
}
