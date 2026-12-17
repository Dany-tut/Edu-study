// node --test scripts/checkRecordingIndex.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { hasPlaybackIndex, isFaststart, webSafePlan } from '../docs/infra/media-sync/index.mjs'

function box(type, ...parts) {
  const buf = Buffer.concat([Buffer.alloc(8), ...parts])
  buf.writeUInt32BE(buf.length)
  buf.write(type, 4, 'ascii')
  return buf
}

function mvhd(version, duration) {
  const data = Buffer.alloc(version ? 112 : 100)
  data[0] = version
  data.writeUInt32BE(1000, version ? 20 : 12)
  if (version) data.writeBigUInt64BE(BigInt(duration), 24)
  else data.writeUInt32BE(duration, 16)
  return box('mvhd', data)
}

const file = (...parts) => Buffer.concat([box('ftyp'), box('moov', ...parts), box('mdat')])
const info = { format: 'mov,mp4', video: { codec_name: 'h264', pix_fmt: 'yuv420p' }, audio: { codec_name: 'aac' } }

test('фрагменты с Диска требуют пересборки даже с moov в начале', async () => {
  const fragmented = file(mvhd(0, 0), box('mvex', box('trex')))
  const url = 'data:video/mp4;base64,' + fragmented.toString('base64')
  assert.equal(webSafePlan(info, await isFaststart(url)), 'remux')
  assert.equal(hasPlaybackIndex(file(mvhd(0, 648563), box('mvex'))), false)
  assert.equal(hasPlaybackIndex(file(mvhd(1, 0))), false)
  assert.equal(hasPlaybackIndex(file(mvhd(0, 0xffffffff))), false)
  assert.equal(hasPlaybackIndex(file(mvhd(1, 0xffffffffffffffffn))), false)
})

test('обычный MP4 с большим индексом копируется по первым 64 КиБ', () => {
  for (const version of [0, 1]) {
    const header = file(mvhd(version, 648563), box('trak', Buffer.alloc(512000))).subarray(0, 65536)
    assert.equal(webSafePlan(info, hasPlaybackIndex(header)), 'copy')
    assert.equal(hasPlaybackIndex(header.subarray(0, 27)), false)
  }
  assert.equal(hasPlaybackIndex(Buffer.concat([box('mdat'), file(mvhd(0, 1))])), false)
  assert.equal(webSafePlan({ ...info, video: { codec_name: 'hevc' } }, true), 'transcode')
})
