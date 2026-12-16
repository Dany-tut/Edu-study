import { readFileSync } from 'node:fs'
import { archivedInstallerPaths, verifyArchivedInstallerOutput } from './archivedInstallerPolicy.mjs'

if (process.env.VERCEL === '1') {
  const { redirects } = JSON.parse(readFileSync('vercel.json', 'utf8'))
  const excludedBytes = verifyArchivedInstallerOutput({
    redirects,
    publicDirectory: 'public',
    outputDirectory: 'dist',
  })
  console.log(`Archived installers excluded from Vercel dist: ${archivedInstallerPaths.length} files, ${excludedBytes} bytes`)
}
