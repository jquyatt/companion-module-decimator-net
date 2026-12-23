import assert from 'node:assert/strict'
import test from 'node:test'
import { buildBetaReport } from '../dist/beta-report.js'
import DecimatorInstance from '../dist/main.js'

const fields = { wheel_sha256: 'a'.repeat(64), model_prefix: 'cld', control: 'Safe Action',
  baseline: 'Off', requested: 'On', expected: 'On', observed: 'On',
  independent_evidence: 'redacted screenshot reference', restore: 'exact', result: 'pass' }

test('report uses the Python beta schema and rejects unsupported passes', () => {
  const report = buildBetaReport(fields, '2.0')
  assert.equal(report.model_prefix, 'CLD')
  assert.equal(report.firmware, '2.0')
  assert.equal(report.schema, 'decimator-net-hardware-beta/1')
  assert.equal(report.candidate_version, '0.2.0b77')
  assert.equal(report.results[0].restore, 'exact')
  assert.throws(() => buildBetaReport({ ...fields, independent_evidence: '' }), /independent/)
  assert.throws(() => buildBetaReport({ ...fields, restore: 'failed' }), /restoration/)
  assert.throws(() => buildBetaReport({ ...fields, wheel_sha256: 'bad' }), /SHA-256/)
  assert.throws(() => buildBetaReport({ ...fields, model_prefix: 'BAD' }), /prefix/)
})

test('Companion report action stays local and exposes validation errors', async () => {
  const state = { actions: {}, values: {} }
  const previous = globalThis.fetch
  let requests = 0
  globalThis.fetch = async (url) => {
    requests++
    assert.equal(String(url), 'http://bench/api/status')
    return { ok: true, json: async () => ({ devices: [{ serial: 'CLDprivate', model: 'MD-HX', firmware: '2.0', online: true }] }) }
  }
  const context = { id: 'test', label: 'test', _isInstanceContext: true,
    setActionDefinitions(v) { state.actions = v }, setFeedbackDefinitions() {}, setPresetDefinitions() {},
    setVariableDefinitions() {}, setVariableValues(v) { Object.assign(state.values, v) }, updateStatus() {},
    checkFeedbacks() {}, checkAllFeedbacks() {}, checkFeedbacksById() {}, saveConfig() {} }
  const instance = new DecimatorInstance(context)
  try {
    await instance.init({ baseUrl: 'http://bench', serial: 'CLDprivate', pollInterval: 10000 }, false, {})
    const before = requests
    await state.actions.prepare_hardware_beta_report.callback({ options: fields })
    assert.equal(requests, before)
    assert.equal(JSON.parse(state.values.beta_report_json).firmware, '2.0')
    assert.ok(!state.values.beta_report_json.includes('CLDprivate'))
    await state.actions.prepare_hardware_beta_report.callback({ options: { ...fields, restore: 'failed' } })
    assert.equal(state.values.beta_report_json, '')
    assert.match(state.values.beta_report_error, /restoration/)
  } finally { await instance.destroy(); globalThis.fetch = previous }
})
