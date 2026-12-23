import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import test from 'node:test'
import DecimatorInstance from '../dist/main.js'

test('Companion controls the Python register fixture through HTTP', {
  skip: !process.env.UCP_PYTHON, timeout: 20000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ucp-companion-'))
  const raw = Buffer.alloc(512)
  raw.write('GW')
  raw[0x7c] = 0xa6
  const image = join(directory, 'synthetic.bin')
  await writeFile(image, raw)
  const child = spawn(process.env.UCP_PYTHON, ['-m', 'decimator_net.ucp_fixture',
    '--image', `MQD001=${image}`, '--port', '0'], { stdio: ['ignore', 'pipe', 'inherit'] })
  const lines = createInterface({ input: child.stdout })
  let instance
  try {
    const line = await new Promise((resolve, reject) => {
      lines.once('line', resolve)
      child.once('error', reject)
      child.once('exit', code => reject(new Error(`Fixture exited ${code}`)))
    })
    const { port } = JSON.parse(line)
    const state = { actions: {}, feedbacks: {}, values: {} }
    const context = { id: 'test', label: 'test', _isInstanceContext: true,
      setActionDefinitions(v) { state.actions = v }, setFeedbackDefinitions(v) { state.feedbacks = v },
      setPresetDefinitions() {}, setVariableDefinitions() {}, setVariableValues(v) { Object.assign(state.values, v) },
      updateStatus() {}, checkFeedbacks() {}, checkAllFeedbacks() {}, checkFeedbacksById() {}, saveConfig() {} }
    instance = new DecimatorInstance(context)
    await instance.init({ baseUrl: `http://127.0.0.1:${port}`, serial: 'MQD001', pollInterval: 10000 }, false, {})
    const match = value => state.feedbacks.ucp_fixture_matches.callback({ options: { field: 'meter-combination', value } })
    const fieldMatch = value => state.feedbacks.ucp_meter_combination_matches.callback({ options: { value } })
    assert.equal(fieldMatch('bar-and-float'), true)
    assert.equal(match('bar-and-float'), true)
    await state.actions.ucp_meter_combination.callback({ options: { value: 'bar' } })
    assert.equal(match('bar'), true)
    assert.equal(fieldMatch('bar'), true)
    assert.equal(fieldMatch('bar-and-float'), false)
    await state.actions.ucp_meter_combination.callback({ options: { value: 'bar-and-float' } })
    assert.equal(fieldMatch('bar-and-float'), true)
    assert.equal(match('bar-and-float'), true)
  } finally {
    await instance?.destroy()
    lines.close()
    child.kill()
    await rm(directory, { recursive: true, force: true })
  }
})
