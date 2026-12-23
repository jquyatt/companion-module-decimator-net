import assert from 'node:assert/strict'
import test from 'node:test'
import DecimatorInstance from '../dist/main.js'

test('live beta requires gateway and explicit module opt-in, fresh version-bound baseline and readback; failure is never retried', async () => {
  const state = { actions: {}, feedbacks: {}, definitions: {}, values: {} }
  const controls = [
    { field: 'meter-combination', label: 'Meter combination', type: 'select', value: 'bar-and-float', live_testable: true, editable: true,
      options: ['bar-and-float','bar','float'].map(value => ({ value, label: value })) },
    { field: 'auto-save', label: 'Auto Save', type: 'text', value: 'off', live_testable: false, editable: false, options: [] },
    { field: 'unknown', label: 'Invalid flag', type: 'text', value: 'off', live_testable: false, editable: true, options: [] },
  ]
  const device = { serial: 'MQD001', model: 'DMON-QUAD', register_version: 'GW', online: true, observed_at: new Date().toISOString(),
    configuration: { ucp_live: false, ucp_controls: controls } }
  const requests = []
  let mode = 'normal'
  let release, entered
  const previous = globalThis.fetch
  globalThis.fetch = async (url, options) => {
    assert.ok(String(url).startsWith('http://fake/'))
    if (String(url).endsWith('/api/status')) {
      device.observed_at = mode === 'stale' ? '2000-01-01T00:00:00Z' : new Date().toISOString()
      return { ok: true, status: 200, json: async () => structuredClone({ devices: [device] }) }
    }
    assert.equal(String(url), 'http://fake/api/ucp/live/control')
    const request = JSON.parse(options.body)
    requests.push(request)
    assert.deepEqual(request, {serial: device.serial, field: 'meter-combination', value: request.value,
      baseline: controls[0].value, register_version: device.register_version})
    assert.equal(options.headers.Authorization, 'Bearer test-only')
    assert.equal(options.signal, undefined, 'no client-side write abort')
    if (mode === 'delayed') {
      entered()
      await new Promise(r => { release = r })
    }
    if (mode === 'network-fail') throw new Error('transport failed')
    if (mode === 'reject') return { ok: false, status: 409, json: async () => ({ error: 'baseline mismatch', report: { readback: 'float', restore_status: 'not-needed' } }) }
    if (mode !== 'mismatch') controls[0].value = request.value
    return { ok: true, status: 200, json: async () => ({ outcome: 'ok' }) }
  }
  const ctx = { id: 'test', label: 'test', _isInstanceContext: true,
    setActionDefinitions(v) { state.actions = v }, setFeedbackDefinitions(v) { state.feedbacks = v },
    setPresetDefinitions() {}, setVariableDefinitions(v) { state.definitions = v },
    setVariableValues(v) { Object.assign(state.values, v) }, updateStatus() {},
    checkFeedbacks() {}, checkAllFeedbacks() {}, checkFeedbacksById() {}, saveConfig() {} }
  const instance = new DecimatorInstance(ctx)
  const conf = {baseUrl:'http://fake',serial:'MQD001',pollInterval:10000}
  const change = value => state.actions.ucp_live_meter_combination.callback({options:{value}})
  try {
    await instance.init(conf,false,{apiToken:'test-only'})
    assert.equal(state.actions.ucp_live_meter_combination, undefined)
    await instance.configUpdated({...conf,enableLiveBeta:true},{apiToken:'test-only'})
    assert.equal(state.actions.ucp_live_meter_combination, undefined, 'gateway not armed')
    device.configuration.ucp_live=true
    await instance.configUpdated({...conf,enableLiveBeta:false},{apiToken:'test-only'})
    assert.equal(state.actions.ucp_live_meter_combination, undefined, 'module not armed')
    await instance.configUpdated({...conf,enableLiveBeta:true},{apiToken:'test-only'})
    assert.ok(state.actions.ucp_live_meter_combination)
    assert.equal(state.actions.ucp_meter_combination, undefined, 'no fixture fallback')
    assert.equal(state.actions.ucp_live_auto_save, undefined)
    assert.equal(state.actions.ucp_live_unknown, undefined)
    assert.equal(state.values.ucp_live_armed,'yes')
    const matches = v => state.feedbacks.ucp_live_meter_combination_matches.callback({ options: { value:v } })
    assert.equal(matches('bar-and-float'),true)
    // Fresh externally changed baseline supersedes previous poll.
    controls[0].value='float'
    await change('bar')
    assert.equal(requests[0].baseline,'float')
    assert.equal(matches('bar'),true)
    assert.equal(state.values.ucp_live_write_status,'readback-matched')
    assert.equal(state.values.ucp_live_write_baseline,'float')
    assert.equal(state.values.ucp_live_meter_combination,'bar')
    await change('float')
    assert.equal(requests[1].baseline,'bar')
    assert.equal(matches('float'),true)
    const n = requests.length
    await change('float')
    assert.equal(requests.length,n,'unchanged request not sent')
    await assert.rejects(change('out-of-range'))
    assert.equal(requests.length,n)
    mode='stale'; await assert.rejects(change('bar')); assert.equal(requests.length,n)
    mode='normal'; const oldAction = state.actions.ucp_live_meter_combination.callback
    device.register_version='XX'
    await assert.rejects(oldAction({options:{value:'bar'}})); assert.equal(requests.length,n)
    device.register_version='GW'; await instance.poll()
    mode='delayed'
    const pending = new Promise(r => {entered=r})
    const firstWrite = change('bar')
    await pending
    await assert.rejects(change('float'))
    release()
    await firstWrite
    assert.equal(requests.length,n+1)
    mode='mismatch'; await assert.rejects(change('float'))
    assert.equal(state.values.ucp_live_write_status,'inspect-before-rearm')
    const after = requests.length
    mode='normal'; await assert.rejects(change('float'))
    assert.equal(requests.length,after,'no write after unknown until explicit rearm')
    await instance.configUpdated({...conf,enableLiveBeta:false},{apiToken:'test-only'})
    assert.equal(state.actions.ucp_live_meter_combination,undefined)
    await instance.configUpdated({...conf,enableLiveBeta:true},{apiToken:'test-only'})
    await change('float')
    assert.equal(matches('float'),true)
    mode='reject'; await assert.rejects(change('bar'))
    assert.equal(state.values.ucp_live_write_status,'inspect-before-rearm')
    assert.equal(state.values.ucp_live_armed,'no')
    assert.equal(state.values.ucp_live_write_restore_status,'not-needed')
    assert.equal(state.values.ucp_live_write_observed,'float')
    await instance.configUpdated({...conf,enableLiveBeta:false},{apiToken:'test-only'})
    await instance.configUpdated({...conf,enableLiveBeta:true},{apiToken:'test-only'})
    mode='network-fail'; await assert.rejects(change('bar'))
    assert.equal(state.values.ucp_live_write_status,'inspect-before-rearm')
    device.online=false; await instance.poll()
    assert.equal(matches('float'),false)
    assert.equal(state.values.ucp_live_armed,'no')
  } finally {await instance.destroy();globalThis.fetch=previous}
})
