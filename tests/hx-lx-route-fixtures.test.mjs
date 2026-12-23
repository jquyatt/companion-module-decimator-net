import assert from 'node:assert/strict'
import test from 'node:test'
import DecimatorInstance from '../dist/main.js'

function harness() {
  const state = { actions: {}, feedbacks: {}, presets: {}, values: {}, statuses: [] }
  const internal = {
    id: 'offline-hx-lx-route-fixture',
    label: 'Offline HX/LX route fixture',
    _isInstanceContext: true,
    setActionDefinitions(value) { state.actions = value },
    setFeedbackDefinitions(value) { state.feedbacks = value },
    setPresetDefinitions(sections, presets) { state.presets = { sections, presets } },
    setVariableDefinitions() {},
    setVariableValues(value) { Object.assign(state.values, value) },
    updateStatus(status, message) { state.statuses.push({ status, message }) },
    checkFeedbacks() {},
    checkAllFeedbacks() {},
    checkFeedbacksById() {},
    saveConfig() {},
  }
  return { state, internal }
}

function response(value) {
  return { ok: true, status: 200, json: async () => structuredClone(value) }
}

async function withFixture(model, serial, configuration, plannedWrites, run) {
  const originalFetch = globalThis.fetch
  const device = {
    model, serial, online: true, firmware: 'fixture-only', observed_at: new Date().toISOString(),
    inputs: structuredClone(configuration.inputs), configuration: structuredClone(configuration),
  }
  const requests = []
  const { state, internal } = harness()
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/api/status')) return response({ devices: [device] })
    const plan = plannedWrites[requests.length]
    assert.ok(plan, `unexpected request ${String(url)}`)
    assert.equal(String(url), `http://fixture${plan.path}`)
    const payload = JSON.parse(options.body)
    assert.deepEqual(payload, { serial, ...plan.payload })
    requests.push(payload)
    Object.assign(device.configuration, plan.readback)
    device.observed_at = new Date(Date.now() + requests.length * 1000).toISOString()
    return response(device)
  }

  const instance = new DecimatorInstance(internal)
  try {
    await instance.init({ baseUrl: 'http://fixture', serial, pollInterval: 10000 }, false, {})
    await run({ state, requests, device })
  } finally {
    await instance.destroy()
    globalThis.fetch = originalFetch
  }
}

test('MD-HX route actions preserve source labels and route feedback across fixture readbacks', async () => {
  const choices = [
    { id: 0, label: 'SDI IN' }, { id: 1, label: 'HDMI IN' }, { id: 2, label: 'Scaler / TPG' },
  ]
  const writes = [
    { path: '/api/hx/hdmi-output-source', payload: { source: 1 }, readback: { hdmi_output_source: 'hdmi_input' } },
    { path: '/api/hx/hdmi-output-source', payload: { source: 2 }, readback: { hdmi_output_source: 'scaler' } },
    { path: '/api/hx/sdi-output-source', payload: { source: 0 }, readback: { sdi_output_source: 'sdi_input' } },
    { path: '/api/hx/sdi-output-source', payload: { source: 2 }, readback: { sdi_output_source: 'scaler' } },
  ]

  await withFixture('MD-HX', 'CLD00001', {
    hdmi_output_source: 'scaler', sdi_output_source: 'scaler',
    inputs: { hdmi: { locked: true }, sdi: { locked: false } },
  }, writes, async ({ state, requests }) => {
    assert.deepEqual(state.actions.set_hdmi_output_source.options[0].choices, choices)
    assert.deepEqual(state.actions.set_sdi_output_source.options[0].choices, choices)
    assert.deepEqual(state.presets.presets.hx_direct.steps[0].down[0], {
      actionId: 'set_hdmi_output_source', options: { source: 1 },
    })
    assert.deepEqual(state.presets.presets.hx_scaler.steps[0].down[0], {
      actionId: 'set_hdmi_output_source', options: { source: 2 },
    })
    const matches = state.feedbacks.configuration_matches.callback
    assert.equal(matches({ options: { state: 'hx_scaler' } }), true)
    assert.equal(state.feedbacks.input_locked.callback({ options: { input: 'hdmi' } }), true)
    assert.equal(state.feedbacks.input_unlocked.callback({ options: { input: 'sdi', state: 'unlocked' } }), true)

    await state.actions.set_hdmi_output_source.callback({ options: { source: 1 } })
    assert.equal(matches({ options: { state: 'hx_direct' } }), true)
    assert.equal(matches({ options: { state: 'hx_scaler' } }), false)
    await state.actions.set_hdmi_output_source.callback({ options: { source: 2 } })
    assert.equal(matches({ options: { state: 'hx_scaler' } }), true)
    await state.actions.set_sdi_output_source.callback({ options: { source: 0 } })
    assert.equal(state.values.sdi_output_source, 'sdi_input')
    await state.actions.set_sdi_output_source.callback({ options: { source: 2 } })
    assert.equal(state.values.sdi_output_source, 'scaler')
    assert.equal(matches({ options: { state: 'hx_scaler' } }), true)
    assert.equal(requests.length, 4)
  })
})

test('MD-LX output-mode labels, real action payload shape, and route feedback match fixture readbacks', async () => {
  const writes = [
    { path: '/api/lx/output-mode', payload: { mode: 3 }, readback: { output_mode: 'HDMI to HDMI and SDI' } },
    { path: '/api/lx/output-mode', payload: { mode: 2 }, readback: { output_mode: 'SDI to HDMI and SDI' } },
  ]
  await withFixture('MD-LX', 'LXA00001', {
    output_mode: 'SDI to HDMI and SDI',
    inputs: { hdmi: { locked: false }, sdi: { locked: true } },
  }, writes, async ({ state, requests }) => {
    assert.deepEqual(state.actions.set_lx_output_mode.options[0].choices, [
      { id: 0, label: 'Auto Select' },
      { id: 1, label: 'SDI to HDMI / HDMI to SDI' },
      { id: 2, label: 'SDI to HDMI and SDI' },
      { id: 3, label: 'HDMI to HDMI and SDI' },
    ])
    assert.deepEqual(state.presets.presets.lx_sdi.steps[0].down[0], {
      actionId: 'set_lx_output_mode', options: { mode: 2 },
    })
    assert.deepEqual(state.presets.presets.lx_hdmi.steps[0].down[0], {
      actionId: 'set_lx_output_mode', options: { mode: 3 },
    })
    const matches = state.feedbacks.configuration_matches.callback
    assert.equal(matches({ options: { state: 'lx_sdi' } }), true)
    assert.equal(state.feedbacks.input_unlocked.callback({ options: { input: 'hdmi', state: 'unlocked' } }), true)
    assert.equal(state.feedbacks.input_locked.callback({ options: { input: 'sdi' } }), true)

    await state.actions.set_lx_output_mode.callback({ options: { mode: 3 } })
    assert.equal(state.values.lx_output_mode, 'HDMI to HDMI and SDI')
    assert.equal(matches({ options: { state: 'lx_hdmi' } }), true)
    assert.equal(matches({ options: { state: 'lx_sdi' } }), false)
    await state.actions.set_lx_output_mode.callback({ options: { mode: 2 } })
    assert.equal(state.values.lx_output_mode, 'SDI to HDMI and SDI')
    assert.equal(matches({ options: { state: 'lx_sdi' } }), true)
    assert.equal(requests.length, 2)
  })
})
