// Keep the repaired standalone checks discoverable and runnable in CI.
import { spawnSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
mkdirSync('node_modules/.cache', { recursive: true })
const checks = [
  ['checkMfaSecurity.mjs'], ['checkI18n.mjs'], ['runBundledFixture.mjs', 'scripts/checkAuthRefreshShield.mjs'],
  ['checkCourseEntryRoutes.mjs'], ['checkHangul.mjs'],
  ['--experimental-vm-modules', 'checkOwnerlessReads.mjs'],
  ['checkPasswordResetSecurity.mjs'], ['checkProvisionSecurity.mjs'],
  ['checkSocialAuthRecovery.mjs'], ['checkTeacherQuickActions.mjs'], ['checkTranscriptionEta.mjs'],
  ['runBundledFixture.mjs', 'scripts/checkStandHomework.mjs'],
  ['runBundledFixture.mjs', 'scripts/checkStandFullReview.mjs'], ['checkSeeds.mjs'],
]
let failed = 0
for (const args of checks) {
  const command = args.map(arg => arg.endsWith('.mjs') && !arg.startsWith('scripts/') ? 'scripts/' + arg : arg)
  const result = spawnSync(process.execPath, command, { stdio: 'inherit' })
  console.log(`${result.status === 0 ? 'PASS' : 'FAIL'} ${command.join(' ')}`)
  if (result.status !== 0) failed++
}
process.exitCode = failed ? 1 : 0
