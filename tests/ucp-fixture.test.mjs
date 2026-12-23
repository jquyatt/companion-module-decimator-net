import assert from 'node:assert/strict'
import test from 'node:test'
import DecimatorInstance from '../dist/main.js'

test('UCP fixture actions, feedback and variables follow readback and restore', async () => {
  const state = { actions: {}, feedbacks: {}, definitions: {}, values: {} }
  const controls = [
    { field: 'meter-combination', label: 'Meter combination', type: 'select', value: 'bar-and-float',
      editable: true, options: ['bar-and-float', 'bar'].map(value => ({ value, label: value })) },
    { field: 'window-1-text', label: 'Window 1 text', type: 'text', value: 'A', editable: true, options: [] },
    { field: 'auto-save', label: 'Auto Save', type: 'select', value: 'off', editable: false, options: [] },
  ]
  const device = { serial: 'MQD001', model: 'DMON-QUAD', online: true,
    configuration: { ucp_fixture: true, ucp_controls: controls } }
  const requests = []
  let delayNextStatus = false, releaseStatus
  const previous = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    let body
    if (String(url).endsWith('/api/status')) {
      body = structuredClone({ devices: [device] })
      if (delayNextStatus) {
        delayNextStatus = false
        await new Promise(resolve => { releaseStatus = resolve })
      }
    }
    else {
      assert.equal(String(url), 'http://bench/api/ucp/fixture/control')
      const request = JSON.parse(options.body)
      requests.push(request)
      assert.equal(request.serial, device.serial)
      const control = controls.find(item => item.field === request.field)
      assert.ok(control?.editable)
      control.value = request.value
      body = { value: control.value }
    }
    return { ok: true, status: 200, json: async () => structuredClone(body) }
  }
  const context = { id: 'test', label: 'test', _isInstanceContext: true,
    setActionDefinitions(v) { state.actions = v }, setFeedbackDefinitions(v) { state.feedbacks = v },
    setPresetDefinitions() {}, setVariableDefinitions(v) { state.definitions = v },
    setVariableValues(v) { Object.assign(state.values, v) }, updateStatus() {},
    checkFeedbacks() {}, checkAllFeedbacks() {}, checkFeedbacksById() {}, saveConfig() {} }
  const instance = new DecimatorInstance(context)
  try {
    await instance.init({ baseUrl: 'http://bench', serial: 'MQD001', pollInterval: 10000 }, false, {})
    assert.ok(state.actions.ucp_meter_combination)
    assert.ok(state.actions.ucp_window_1_text)
    assert.equal(state.actions.ucp_auto_save, undefined)
    assert.ok(state.definitions.ucp_meter_combination)
    const fieldMatch = value => state.feedbacks.ucp_meter_combination_matches.callback({ options: { value } })
    assert.equal(fieldMatch('bar-and-float'), true)
    assert.ok(state.feedbacks.ucp_auto_save_matches)

    const matches = value => state.feedbacks.ucp_fixture_matches.callback({
      options: { field: 'meter-combination', value },
    })
    assert.equal(matches('bar-and-float'), true)
    delayNextStatus = true
    const oldPoll = instance.poll()
    assert.equal(typeof releaseStatus, 'function')
    const change = state.actions.ucp_meter_combination.callback({ options: { value: 'bar' } })
    await new Promise(resolve => setImmediate(resolve))
    releaseStatus()
    await Promise.all([oldPoll, change])
    assert.equal(matches('bar'), true)
    assert.equal(fieldMatch('bar'), true)
    assert.equal(fieldMatch('bar-and-float'), false)
    assert.equal(state.values.ucp_meter_combination, 'bar')
    await state.actions.ucp_meter_combination.callback({ options: { value: 'bar-and-float' } })
    assert.equal(matches('bar-and-float'), true)
    assert.deepEqual(requests.map(r => r.value), ['bar', 'bar-and-float'])
    device.online = false
    await instance.poll()
    assert.equal(matches('bar-and-float'), false)
    await assert.rejects(state.actions.ucp_meter_combination.callback({ options: { value: 'bar' } }))
    assert.equal(requests.length, 2)
  } finally {
    await instance.destroy()
    globalThis.fetch = previous
  }
})
