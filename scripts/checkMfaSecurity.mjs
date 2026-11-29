// Node-compatible release guard for the actual shared Edge helper.
import assert from 'node:assert/strict'
import { isAssistantToken, ASSISTANT_TOKEN_REFUSED, mfaPending, secondStepPassed } from '../supabase/functions/_shared/mfa.ts'
const token = claims => 'Bearer x.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.x'
for (const claims of [{}, { aal: 'aal2' }, { amr: [{ method: 'passkey' }] }]) {
  const complete = claims.aal === 'aal2' || !!claims.amr
  assert.equal(secondStepPassed(token(claims)), complete)
  assert.equal(mfaPending({ factors: [{ status: 'verified' }] }, token(claims)), !complete)
  for (const user of [null, { factors: [] }, { factors: [{ status: 'verified' }] }]) {
    assert.equal(isAssistantToken(token({ ...claims, client_id: 'assistant' })), true)
    assert.equal(mfaPending(user, token({ ...claims, client_id: 'assistant' })), true)
  }
}
for (const claims of [null, [], 42, 'text', { client_id: '' }, { client_id: 42 }]) {
  assert.equal(isAssistantToken(token(claims)), false)
  assert.equal(secondStepPassed(token(claims)), false)
}
assert.equal(secondStepPassed('Bearer malformed'), false)
assert.equal(ASSISTANT_TOKEN_REFUSED.code, 'assistant_direct_access')
console.log('PASS shared MFA: assistant tokens refused with/without factors, aal2/passkey retained, malformed claims safe')
