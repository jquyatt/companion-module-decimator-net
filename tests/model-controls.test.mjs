import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import DecimatorInstance from '../dist/main.js'

const modelControlFixtures = JSON.parse(readFileSync(new URL('./fixtures/model-controls.json', import.meta.url), 'utf8'))

function makeHarness() {
  const state = { actions: {}, feedbacks: {}, presets: {}, definitions: {}, values: {}, statuses: [] }
  const internal = {
    id: 'test-instance',
    label: 'Decimator test',
    _isInstanceContext: true,
    setActionDefinitions(value) { state.actions = value },
    setFeedbackDefinitions(value) { state.feedbacks = value },
    setPresetDefinitions(sections, presets) { state.presets = { sections, presets } },
    setVariableDefinitions(value) { state.definitions = value },
    setVariableValues(value) { Object.assign(state.values, value) },
    updateStatus(status, message) { state.statuses.push({ status, message }) },
    checkFeedbacks() {},
    checkAllFeedbacks() {},
    checkFeedbacksById() {},
    saveConfig() {},
  }
  return { state, internal }
}

function jsonResponse(value, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => structuredClone(value) }
}

function makeDevice(model, serial, controls) {
  return { model, serial, online: true, firmware: model === 'DMON-QUAD' ? '1.0' : '1.5',
    observed_at: new Date().toISOString(),
    configuration: { controls: structuredClone(controls) } }
}

async function withModule(model, serial, controls, run, modelControlResponse, statusExtras = {}) {
  const originalFetch = globalThis.fetch
  const device = makeDevice(model, serial, controls)
  const requests = []
  const { state, internal } = makeHarness()
  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/api/status')) return jsonResponse({ devices: [device], ...structuredClone(statusExtras) })
    assert.equal(String(url), 'http://bench/api/model/control')
    const payload = JSON.parse(options.body)
    requests.push(payload)
    if (modelControlResponse) return modelControlResponse(payload, device, options)
    const control = device.configuration.controls.find((item) => item.field === payload.field)
    assert.ok(control, `unknown test control ${payload.field}`)
    control.value = payload.value
    device.observed_at = new Date(Date.now() + 1000).toISOString()
    return jsonResponse(device)
  }
  const instance = new DecimatorInstance(internal)
  try {
    await instance.init({ baseUrl: 'http://bench', serial, pollInterval: 10000 }, false, {})
    await run({ state, requests, instance, device })
  } finally {
    await instance.destroy()
    globalThis.fetch = originalFetch
  }
}

test('publishes only the selected serial service write journal state', async () => {
  const journal = {
    KPA00001: {
      status: 'unknown', field: 'ReturnToStatusTime', started_at: '2026-12-12T19:41:00Z',
      error: 'RuntimeError: requested 2; same-handle readback 2; reopened-device readback 0',
    },
    MQD00001: { status: 'pending', field: 'UMD_W1', started_at: '2026-12-12T19:40:00Z' },
  }

  await withModule('12G-CROSS', 'KPA00001', [], async ({ state }) => {
    assert.equal(state.values.service_control_write_status, 'unknown')
    assert.equal(state.values.service_control_write_field, 'ReturnToStatusTime')
    assert.equal(state.values.service_control_write_started_at, '2026-12-12T19:41:00Z')
    assert.equal(state.values.service_control_write_error,
      'RuntimeError: requested 2; same-handle readback 2; reopened-device readback 0')
  }, undefined, { control_writes: journal })
})

test('DMON controls generate Companion actions and send typed values through verified model-control writes', async () => {
  const controls = [
    { field: 'OutputSelect', label: 'Output selection', area: 'Control', type: 'select', value: 0,
      options: [{ value: 0, label: 'Multi-View' }, { value: 1, label: 'Window 1' }] },
    { field: 'AutoSave', label: 'Auto Save', area: 'Setup', type: 'toggle', value: 1 },
    { field: 'DemoCycleTime', label: 'Demo cycle time', area: 'Setup', type: 'number', value: 10, min: 1, max: 256, step: 1 },
    { field: 'UMD_W1', label: 'Window 1 UMD', area: 'UMDs', type: 'text', value: 'UMD 1', maxLength: 16 },
    { field: 'UMDs_All_Enable', label: 'All window UMDs', area: 'UMDs', type: 'group_toggle', value: 2,
      state_options: [{ value: 0, label: 'All Off' }, { value: 1, label: 'All On' }, { value: 2, label: 'Mixed' }],
      actions: [{ id: 'all_on', label: 'All On', value: 1 }, { id: 'all_off', label: 'All Off', value: 0 }] },
  ]

  await withModule('DMON-QUAD', 'MQD00001', controls, async ({ state, requests }) => {
    assert.ok(state.actions.set_dmon_outputselect)
    assert.ok(state.actions.set_dmon_autosave)
    assert.ok(state.actions.set_dmon_democycletime)
    assert.ok(state.actions.set_dmon_umd_w1)
    assert.ok(state.actions.set_dmon_umds_all_enable_all_on)
    assert.ok(state.actions.set_dmon_umds_all_enable_all_off)

    assert.deepEqual(state.actions.set_dmon_outputselect.options[0].choices,
      [{ id: 0, label: 'Multi-View' }, { id: 1, label: 'Window 1' }])
    assert.equal(state.actions.set_dmon_autosave.options[0].type, 'checkbox')
    assert.equal(state.actions.set_dmon_democycletime.options[0].min, 1)
    assert.equal(state.actions.set_dmon_democycletime.options[0].max, 256)
    assert.equal(state.actions.set_dmon_umd_w1.options[0].type, 'textinput')
    assert.equal(state.definitions.dmon_control_outputselect_label.name,
      'DMON-QUAD Output selection control label')
    assert.equal(state.values.dmon_control_outputselect, '0')
    assert.equal(state.values.dmon_control_outputselect_label, 'Multi-View')
    assert.equal(state.values.dmon_control_autosave_label, 'On')
    assert.equal(state.values.dmon_control_umd_w1, 'UMD 1')
    assert.equal(state.values.dmon_control_umds_all_enable, '2')
    assert.equal(state.values.dmon_control_umds_all_enable_label, 'Mixed')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'UMDs_All_Enable', value: 'Mixed' } }), true)
    assert.equal(state.feedbacks.model_control_matches.options[1].label, 'Expected value or menu label')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'OutputSelect', value: 'Multi-View' } }), true)

    await state.actions.set_dmon_outputselect.callback({ options: { value: 1 } })
    await state.actions.set_dmon_autosave.callback({ options: { value: false } })
    await state.actions.set_dmon_democycletime.callback({ options: { value: 11 } })
    const savedUmdW1 = state.values.dmon_control_umd_w1
    await state.actions.set_dmon_umd_w1.callback({ options: { value: 'TEST W1' } })
    assert.equal(state.values.dmon_control_umd_w1, 'TEST W1')
    assert.equal(state.values.model_control_status, 'succeeded')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'UMD_W1', value: 'TEST W1' } }), true)
    await state.actions.set_dmon_umd_w1.callback({ options: { value: savedUmdW1 } })
    assert.equal(state.values.dmon_control_umd_w1, savedUmdW1)
    assert.equal(state.values.model_control_status, 'succeeded')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'UMD_W1', value: savedUmdW1 } }), true)
    await state.actions.set_dmon_umds_all_enable_all_on.callback()
    assert.equal(state.values.dmon_control_umds_all_enable, '1')
    assert.equal(state.values.dmon_control_umds_all_enable_label, 'All On')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'UMDs_All_Enable', value: 'All On' } }), true)
    await state.actions.set_dmon_umds_all_enable_all_off.callback()

    assert.deepEqual(requests, [
      { serial: 'MQD00001', model: 'DMON-QUAD', field: 'OutputSelect', value: 1 },
      { serial: 'MQD00001', model: 'DMON-QUAD', field: 'AutoSave', value: 0 },
      { serial: 'MQD00001', model: 'DMON-QUAD', field: 'DemoCycleTime', value: 11 },
      { serial: 'MQD00001', model: 'DMON-QUAD', field: 'UMD_W1', value: 'TEST W1' },
      { serial: 'MQD00001', model: 'DMON-QUAD', field: 'UMD_W1', value: 'UMD 1' },
      { serial: 'MQD00001', model: 'DMON-QUAD', field: 'UMDs_All_Enable', value: 1 },
      { serial: 'MQD00001', model: 'DMON-QUAD', field: 'UMDs_All_Enable', value: 0 },
    ])
    assert.equal(state.values.model_control_status, 'succeeded')
    assert.equal(state.values.dmon_control_democycletime, '11')
    assert.equal(state.values.dmon_control_outputselect, '1')
    assert.equal(state.values.dmon_control_outputselect_label, 'Window 1')
    assert.equal(state.values.dmon_control_autosave, '0')
    assert.equal(state.values.dmon_control_autosave_label, 'Off')
    assert.ok(state.feedbacks.model_control_matches)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'OutputSelect', value: 'Window 1' } }), true)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'AutoSave', value: 'Off' } }), true)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'DemoCycleTime', value: '11' } }), true)
  })
})

test('CROSS Return to Status exposes same-handle vs reopened readback and gates retry', async () => {
  const controls = [
    { field: 'ReturnToStatusTime', label: 'Return to status time', area: 'Setup', type: 'select', value: 0,
      options: [{ value: 0, label: '5 seconds' }, { value: 2, label: '30 seconds' }, { value: 7, label: 'NEVER' }] },
  ]
  let calls = 0
  await withModule('12G-CROSS', 'KPA00001', controls, async ({ state, requests, instance, device }) => {
    const action = state.actions.set_cross_returntostatustime
    assert.ok(action)

    await action.callback({ options: { value: 2 } })
    assert.equal(state.values.model_control_status, 'unknown')
    assert.match(state.values.model_control_error, /Do not retry/)
    assert.match(state.values.model_control_error, /ReturnToStatusTime: requested 2; same-handle readback 2; reopened-device readback 0/)
    assert.equal(state.values.model_control_http_status, '409')
    assert.equal(state.values.model_control_service_outcome, 'unknown')
    assert.match(state.values.model_control_service_detail, /ReturnToStatusTime: requested 2; same-handle readback 2; reopened-device readback 0/)
    assert.equal(state.values.model_control_requested_value, '2')
    assert.equal(state.values.service_control_write_status, 'unknown')
    assert.equal(state.values.service_control_write_field, 'ReturnToStatusTime')
    assert.equal(state.values.service_control_write_started_at, '2026-12-12T20:00:00Z')
    assert.ok(Number.isFinite(Date.parse(state.values.model_control_started_at)))
    assert.ok(Number.isFinite(Date.parse(state.values.model_control_response_at)))
    assert.deepEqual(requests[0], {
      serial: 'KPA00001', model: '12G-CROSS', field: 'ReturnToStatusTime', value: 2,
    })
    assert.equal(requests.length, 1)

    await action.callback({ options: { value: 7 } })
    await new Promise((resolve) => setTimeout(resolve, 10))
    assert.equal(requests.length, 1, 'a second button press is gated while the outcome is unknown')
    assert.equal(state.values.model_control_status, 'unknown')

    device.configuration.controls[0].value = 0
    device.observed_at = new Date(Date.now() + 1000).toISOString()
    await instance.poll()
    assert.equal(state.values.model_control_status, 'failed')
    assert.match(state.values.model_control_error, /Fresh readback for ReturnToStatusTime is 0; requested 2 was not confirmed/)

    await action.callback({ options: { value: 0 } })
    assert.equal(requests.length, 2, 'a new user action is allowed after fresh readback resolves the hold')
    assert.equal(state.values.model_control_status, 'succeeded')
    assert.deepEqual(requests[1], {
      serial: 'KPA00001', model: '12G-CROSS', field: 'ReturnToStatusTime', value: 0,
    })
  }, async (payload, device, options) => {
    calls += 1
    assert.equal(options.signal, undefined, 'the USB write request is not aborted by a client timer')
    if (calls === 1) {
      return jsonResponse({
        error: 'Control outcome is unknown. Do not retry.',
        detail: 'RuntimeError: ReturnToStatusTime: requested 2; same-handle readback 2; reopened-device readback 0',
        outcome: 'unknown',
        control_writes: {
          KPA00001: {
            status: 'unknown', field: 'ReturnToStatusTime', started_at: '2026-12-12T20:00:00Z',
            error: 'RuntimeError: ReturnToStatusTime: requested 2; same-handle readback 2; reopened-device readback 0',
          },
        },
      }, 409)
    }
    const control = device.configuration.controls.find((item) => item.field === payload.field)
    control.value = payload.value
    device.observed_at = new Date(Date.now() + 1000).toISOString()
    return jsonResponse(device)
  })
})

test('Companion does not send DMON UMD writes while the selected device is offline or its readback is stale', async () => {
  const controls = [
    { field: 'UMD_W1', label: 'Window 1 UMD', area: 'UMDs', type: 'text', value: 'UMD 1', maxLength: 16 },
  ]

  await withModule('DMON-QUAD', 'MQD00001', controls, async ({ state, requests, instance, device }) => {
    const action = state.actions.set_dmon_umd_w1
    assert.ok(action)

    device.online = false
    device.observed_at = new Date().toISOString()
    await instance.poll()
    await action.callback({ options: { value: 'TEST W1' } })
    assert.equal(requests.length, 0)
    assert.equal(state.values.model_control_status, 'failed')
    assert.match(state.values.model_control_error, /device is offline; no control request was sent/)

    device.online = true
    device.observed_at = new Date(Date.now() - 60_000).toISOString()
    await instance.poll()
    await action.callback({ options: { value: 'TEST W1' } })
    assert.equal(requests.length, 0)
    assert.equal(state.values.model_control_status, 'failed')
    assert.match(state.values.model_control_error, /readback is stale or missing; no control request was sent/)
  })
})

test('Companion reports success only when fresh returned readback confirms the requested control value', async () => {
  const controls = [
    { field: 'SO_Source', label: 'SDI output source', area: 'Control / routing', type: 'select', value: 2,
      options: [{ value: 0, label: 'SDI IN' }, { value: 1, label: 'HDMI IN' }, { value: 2, label: 'Scaler/TPG' }] },
  ]

  await withModule('12G-CROSS', 'KPA00001', controls, async ({ state, requests, device }) => {
    await state.actions.set_cross_so_source.callback({ options: { value: 0 } })
    assert.equal(requests.length, 1)
    assert.equal(device.configuration.controls[0].value, 2)
    assert.equal(state.values.model_control_status, 'failed')
    assert.match(state.values.model_control_error, /requested 0 was not confirmed/)
    assert.equal(state.values.model_control_http_status, '200')
    assert.equal(state.values.model_control_service_outcome, 'http_success')
    assert.equal(state.values.model_control_requested_value, '0')
    assert.ok(Number.isFinite(Date.parse(state.values.model_control_started_at)))
    assert.ok(Number.isFinite(Date.parse(state.values.model_control_response_at)))
  }, async (_payload, device) => {
    device.observed_at = new Date(Date.now() + 1000).toISOString()
    return jsonResponse(device)
  })
})

test('12G-CROSS routing and format actions round trip generated choices and readback', async () => {
  const controls = [
    { field: 'SO_Source', label: 'SDI output source', area: 'Control / routing', type: 'select', value: 2,
      options: [{ value: 0, label: 'SDI IN' }, { value: 1, label: 'HDMI IN' }, { value: 2, label: 'Scaler/TPG' }] },
    { field: 'DUCFormat', label: 'Scaler output format', area: 'Scaling / TPG', type: 'select', value: 24,
      options: [{ value: 23, label: 'HD 1920x1080p24' }, { value: 24, label: 'HD 1920x1080p23.98' }] },
    { field: 'AutoSave', label: 'Auto Save', area: 'Setup', type: 'toggle', value: 1 },
    { field: 'DUC_MOT_DET_LEVEL', label: 'Motion detect level', area: 'Scaling / TPG', type: 'number',
      value: 32, min: 0, max: 1023, step: 1 },
  ]

  await withModule('12G-CROSS', 'KPA00001', controls, async ({ state, requests }) => {
    const routeAction = state.actions.set_cross_so_source
    assert.ok(state.actions.set_cross_ducformat)
    assert.ok(routeAction)
    assert.deepEqual(routeAction.options[0].choices, [
      { id: 0, label: 'SDI IN' }, { id: 1, label: 'HDMI IN' }, { id: 2, label: 'Scaler/TPG' },
    ])
    assert.deepEqual(state.actions.set_cross_ducformat.options[0].choices, [
      { id: 23, label: 'HD 1920x1080p24' }, { id: 24, label: 'HD 1920x1080p23.98' },
    ])
    assert.equal(state.actions.set_cross_autosave.options[0].type, 'checkbox')
    assert.equal(state.actions.set_cross_duc_mot_det_level.options[0].type, 'number')
    assert.equal(state.actions.set_cross_duc_mot_det_level.options[0].max, 1023)

    await routeAction.callback({ options: { value: 0 } })
    assert.equal(state.values.cross_control_so_source, '0')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'SO_Source', value: '0' } }), true)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'SO_Source', value: 'SDI IN' } }), true)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'SO_Source', value: '2' } }), false)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'SO_Source', value: 'Scaler/TPG' } }), false)

    // Restore the mocked baseline after proving a changed readback.
    await routeAction.callback({ options: { value: 2 } })
    assert.equal(state.values.cross_control_so_source, '2')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'SO_Source', value: '2' } }), true)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'SO_Source', value: 'Scaler/TPG' } }), true)

    await state.actions.set_cross_ducformat.callback({ options: { value: 23 } })
    assert.equal(state.values.cross_control_ducformat, '23')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'DUCFormat', value: '23' } }), true)
    await state.actions.set_cross_ducformat.callback({ options: { value: 24 } })
    assert.equal(state.values.cross_control_ducformat, '24')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'DUCFormat', value: '24' } }), true)

    await state.actions.set_cross_autosave.callback({ options: { value: false } })
    assert.equal(state.values.cross_control_autosave, '0')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'AutoSave', value: '0' } }), true)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'AutoSave', value: 'Off' } }), true)
    await state.actions.set_cross_autosave.callback({ options: { value: true } })
    assert.equal(state.values.cross_control_autosave, '1')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'AutoSave', value: '1' } }), true)
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'AutoSave', value: 'On' } }), true)

    await state.actions.set_cross_duc_mot_det_level.callback({ options: { value: 33 } })
    assert.equal(state.values.cross_control_duc_mot_det_level, '33')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'DUC_MOT_DET_LEVEL', value: '33' } }), true)
    await state.actions.set_cross_duc_mot_det_level.callback({ options: { value: 32 } })
    assert.equal(state.values.cross_control_duc_mot_det_level, '32')
    assert.equal(state.feedbacks.model_control_matches.callback({ options: { field: 'DUC_MOT_DET_LEVEL', value: '32' } }), true)

    assert.deepEqual(requests, [
      { serial: 'KPA00001', model: '12G-CROSS', field: 'SO_Source', value: 0 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'SO_Source', value: 2 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'DUCFormat', value: 23 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'DUCFormat', value: 24 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'AutoSave', value: 0 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'AutoSave', value: 1 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'DUC_MOT_DET_LEVEL', value: 33 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'DUC_MOT_DET_LEVEL', value: 32 },
    ])
    assert.equal(state.values.model_control_status, 'succeeded')
  })
})

test('CROSS and DMON route presets report active state from the service register representation', async () => {
  await withModule('12G-CROSS', 'KPA00001', [
    { field: 'SO_Source', label: 'SDI output source', area: 'Control / routing', type: 'select', value: 2,
      options: [{ value: 0, label: 'SDI IN' }, { value: 1, label: 'HDMI IN' }, { value: 2, label: 'Scaler/TPG' }] },
  ], async ({ state, device, instance }) => {
    device.configuration.SO_Source = 'DUC'
    await instance.poll()
    const feedback = state.feedbacks.configuration_matches
    assert.equal(feedback.options[0].default, 'cross_scaler_output')
    assert.deepEqual(feedback.options[0].choices.map((item) => item.id),
      ['cross_sdi_input', 'cross_hdmi_input', 'cross_scaler_output'])
    assert.equal(feedback.callback({ options: { state: 'cross_scaler_output' } }), true)
    assert.equal(feedback.callback({ options: { state: 'cross_sdi_input' } }), false)
    assert.equal(feedback.callback({ options: { state: 'dmon_multiview' } }), false)
  })

  await withModule('DMON-QUAD', 'MQD00001', [
    { field: 'OutputSelect', label: 'Output selection', area: 'Control / multiview', type: 'select', value: 0,
      options: [{ value: 0, label: 'Multi-View' }, { value: 1, label: 'Window 1' }] },
  ], async ({ state, device, instance }) => {
    device.configuration.OutputSelect = 0
    await instance.poll()
    const feedback = state.feedbacks.configuration_matches
    assert.equal(feedback.options[0].default, 'dmon_multiview')
    assert.deepEqual(feedback.options[0].choices.map((item) => item.id),
      ['dmon_multiview', 'dmon_window_1', 'dmon_window_2', 'dmon_window_3', 'dmon_window_4'])
    assert.equal(feedback.callback({ options: { state: 'dmon_multiview' } }), true)
    assert.equal(feedback.callback({ options: { state: 'dmon_window_1' } }), false)
    assert.equal(feedback.callback({ options: { state: 'cross_scaler_output' } }), false)
  })
})

test('12G-CROSS colour actions use the UCP labels and menu choices', async () => {
  const spaces = (field, label, choices) => ({ field, label, area: 'Colour', type: 'select', value: choices[0].value, options: choices })
  const toggles = [
    ['SI_CS_3G_Always', 'SDI 3G IN Use Always'],
    ['SI_CS_UD_Always', 'SDI 6G/12G IN Use Always'],
    ['HI_CS_3G_Always', 'HDMI 3G IN Use Always'],
    ['HI_CS_UD_Always', 'HDMI 6G/12G IN Use Always'],
    ['HI_CS_VESA_Always', 'HDMI VESA IN Use Always'],
    ['HO_RGB_Full', 'HDMI RGB OUT full range'],
    ['HO_YCbCr_Full', 'HDMI Y,Cb,Cr OUT full range'],
  ].map(([field, label]) => ({ field, label, area: 'Colour', type: 'toggle', value: 0 }))
  const controls = [
    spaces('SI_CS_3G', 'SDI 3G IN colour space', [{ value: 0, label: '709' }, { value: 1, label: '2020' }]),
    spaces('SI_CS_UD', 'SDI 6G/12G IN colour space', [{ value: 0, label: '709' }, { value: 1, label: '2020' }]),
    spaces('HI_CS_3G', 'HDMI 3G IN colour space', [{ value: 0, label: '709' }, { value: 1, label: '2020' }]),
    spaces('HI_CS_UD', 'HDMI 6G/12G IN colour space', [{ value: 0, label: '709' }, { value: 1, label: '2020' }]),
    spaces('HI_CS_VESA', 'HDMI VESA IN colour space', [
      { value: 0, label: '601' }, { value: 1, label: '709' }, { value: 2, label: '2020' },
    ]),
    ...toggles,
  ]

  await withModule('12G-CROSS', 'KPA00001', controls, async ({ state }) => {
    for (const control of controls) {
      const actionId = `set_cross_${control.field.toLowerCase()}`
      const action = state.actions[actionId]
      assert.ok(action, `missing Companion action ${actionId}`)
      assert.equal(action.name, `Set 12G-CROSS ${control.label}`)
      if (control.type === 'select') {
        assert.equal(action.options[0].type, 'dropdown')
        assert.deepEqual(action.options[0].choices, control.options.map((item) => ({ id: item.value, label: item.label })))
      } else {
        assert.equal(action.options[0].type, 'checkbox')
      }
    }
  })
})

function alternateControlValue(control) {
  if (control.type === 'select') {
    const option = control.options.find((item) => item.value !== control.value)
    assert.ok(option, `${control.field} has no alternate select option`)
    return option.value
  }
  if (control.type === 'toggle') return !Boolean(control.value)
  if (control.type === 'group_toggle') return Number(control.value) === 1 ? 0 : 1
  if (control.type === 'number') {
    const baseline = Number(control.value)
    const minimum = Number(control.min ?? 0)
    const maximum = Number(control.max ?? 255)
    const step = Number(control.step ?? 1)
    const incremented = baseline + step
    const candidate = incremented <= maximum ? incremented : baseline - step
    assert.ok(candidate >= minimum && candidate <= maximum && candidate !== baseline,
      `${control.field} has no valid alternate numeric value`)
    return candidate
  }
  if (control.type === 'text') return control.value === 'BENCH' ? 'TEST' : 'BENCH'
  assert.fail(`unsupported fixture type ${control.type} for ${control.field}`)
}

async function exerciseAllModelControls(model, serial, controls, expectedCount) {
  assert.equal(controls.length, expectedCount)
  const modelKey = model === '12G-CROSS' ? 'cross' : 'dmon'

  await withModule(model, serial, controls, async ({ state, requests }) => {
    const expectedRequests = []
    for (const control of controls) {
      const baseActionId = `set_${modelKey}_${control.field.toLowerCase()}`
      const actionId = control.type === 'group_toggle'
        ? `${baseActionId}_${control.actions.find((item) => Number(item.value) !== Number(control.value)).id}`
        : baseActionId
      const action = state.actions[actionId]
      assert.ok(action, `missing Companion action ${actionId}`)
      const option = action.options[0]
      const baseline = control.value
      const changed = alternateControlValue(control)
      const variableId = `${modelKey}_control_${control.field.toLowerCase()}`
      const feedback = state.feedbacks.model_control_matches

      if (control.type === 'group_toggle') {
        assert.equal(action.options.length, 0)
        assert.equal(action.name, `Set ${model} ${control.label}: ${control.actions.find((item) => Number(item.value) === changed).label}`)
      } else if (control.type === 'select') {
        assert.equal(action.name, `Set ${model} ${control.label}`, `${control.field} action label`)
        assert.equal(option.label, control.label, `${control.field} value label`)
        assert.equal(option.type, 'dropdown')
        assert.deepEqual(option.choices, control.options.map((item) => ({ id: item.value, label: item.label })))
      } else if (control.type === 'toggle') {
        assert.equal(action.name, `Set ${model} ${control.label}`, `${control.field} action label`)
        assert.equal(option.label, control.label, `${control.field} value label`)
        assert.equal(option.type, 'checkbox')
      } else if (control.type === 'number') {
        assert.equal(action.name, `Set ${model} ${control.label}`, `${control.field} action label`)
        assert.equal(option.label, control.label, `${control.field} value label`)
        assert.equal(option.type, 'number')
        assert.equal(option.min, control.min)
        assert.equal(option.max, control.max)
        assert.equal(option.step, control.step ?? 1)
      } else {
        assert.equal(action.name, `Set ${model} ${control.label}`, `${control.field} action label`)
        assert.equal(option.label, control.label, `${control.field} value label`)
        assert.equal(option.type, 'textinput')
      }

      const changedAction = control.type === 'group_toggle'
        ? state.actions[`${baseActionId}_${control.actions.find((item) => Number(item.value) === Number(changed)).id}`]
        : action
      await changedAction.callback(control.type === 'group_toggle' ? undefined : { options: { value: changed } })
      const changedPayloadValue = control.type === 'toggle' ? Number(changed) : changed
      expectedRequests.push({ serial, model, field: control.field, value: changedPayloadValue })
      assert.equal(state.values[variableId], String(changedPayloadValue), `${control.field} changed readback`)
      if (control.type === 'select') {
        const changedOption = control.options.find((item) => String(item.value) === String(changedPayloadValue))
        assert.equal(state.definitions[`${variableId}_label`]?.name,
          `${model} ${control.label} control label`, `${control.field} label variable definition`)
        assert.equal(state.values[`${variableId}_label`], changedOption?.label, `${control.field} changed label`)
      } else if (control.type === 'toggle') {
        assert.equal(state.definitions[`${variableId}_label`]?.name,
          `${model} ${control.label} control label`, `${control.field} label variable definition`)
        assert.equal(state.values[`${variableId}_label`], Number(changedPayloadValue) ? 'On' : 'Off',
          `${control.field} changed label`)
      } else if (control.type === 'group_toggle') {
        const changedOption = control.state_options.find((item) => String(item.value) === String(changedPayloadValue))
        assert.equal(state.definitions[`${variableId}_label`]?.name,
          `${model} ${control.label} control label`, `${control.field} label variable definition`)
        assert.equal(state.values[`${variableId}_label`], changedOption?.label, `${control.field} changed label`)
      }
      assert.equal(feedback.callback({ options: { field: control.field, value: String(changedPayloadValue) } }), true)
      assert.equal(feedback.callback({ options: { field: control.field, value: String(baseline) } }), false)

      const restoreAction = control.type === 'group_toggle'
        ? state.actions[`${baseActionId}_${control.actions.find((item) => Number(item.value) === Number(baseline)).id}`]
        : action
      await restoreAction.callback(control.type === 'group_toggle' ? undefined : { options: { value: baseline } })
      const baselinePayloadValue = control.type === 'toggle' ? Number(Boolean(baseline)) : baseline
      expectedRequests.push({ serial, model, field: control.field, value: baselinePayloadValue })
      assert.equal(state.values[variableId], String(baselinePayloadValue), `${control.field} restored readback`)
      if (control.type === 'select') {
        const baselineOption = control.options.find((item) => String(item.value) === String(baselinePayloadValue))
        assert.equal(state.values[`${variableId}_label`], baselineOption?.label, `${control.field} restored label`)
      } else if (control.type === 'toggle') {
        assert.equal(state.values[`${variableId}_label`], Number(baselinePayloadValue) ? 'On' : 'Off',
          `${control.field} restored label`)
      } else if (control.type === 'group_toggle') {
        const baselineOption = control.state_options.find((item) => String(item.value) === String(baselinePayloadValue))
        assert.equal(state.values[`${variableId}_label`], baselineOption?.label, `${control.field} restored label`)
      }
      assert.equal(feedback.callback({ options: { field: control.field, value: String(baselinePayloadValue) } }), true)
    }

    if (model === '12G-CROSS') {
      const aspect = controls.find((control) => control.field === 'Aspect_Image_Output')
      assert.ok(aspect, 'missing CROSS output-image aspect fixture')
      const action = state.actions.set_cross_aspect_image_output
      assert.ok(action, 'missing CROSS output-image aspect action')
      const variableId = `${modelKey}_control_aspect_image_output`
      const feedback = state.feedbacks.model_control_matches
      for (const value of [4, 5, aspect.value]) {
        await action.callback({ options: { value } })
        expectedRequests.push({ serial, model, field: aspect.field, value })
        assert.equal(state.values[variableId], String(value), `Aspect_Image_Output ${value} readback`)
        assert.equal(feedback.callback({ options: { field: aspect.field, value: String(value) } }), true)
      }
    }

    assert.deepEqual(requests, expectedRequests)
    assert.equal(state.values.model_control_status, 'succeeded')
  })
}

test('all mapped 12G-CROSS controls generate Companion actions with mocked change/readback/restore', async () => {
  await exerciseAllModelControls('12G-CROSS', 'KPA00001', modelControlFixtures.models['12G-CROSS'], 45)
})

test('12G-CROSS LCD off action uses the captured NEVER baseline and restores it in the fixture', async () => {
  const controls = structuredClone(modelControlFixtures.models['12G-CROSS'])
  const timer = controls.find((control) => control.field === 'LCDOffTime')
  assert.ok(timer, 'missing CROSS LCD off timer fixture')
  timer.value = 7 // Captured KPA00001 baseline: NEVER.

  await withModule('12G-CROSS', 'KPA00001', controls, async ({ state, requests, device }) => {
    const action = state.actions.set_cross_lcdofftime
    assert.ok(action, 'missing Set 12G-CROSS LCD off time action')
    assert.equal(action.name, 'Set 12G-CROSS LCD off time')
    assert.deepEqual(action.options[0].choices, [
      { id: 0, label: '5 seconds' }, { id: 1, label: '15 seconds' },
      { id: 2, label: '30 seconds' }, { id: 3, label: '1 minute' },
      { id: 4, label: '5 minutes' }, { id: 5, label: '10 minutes' },
      { id: 6, label: '30 minutes' }, { id: 7, label: 'NEVER' },
    ])
    assert.equal(state.values.cross_control_lcdofftime, '7')
    assert.equal(state.values.cross_control_lcdofftime_label, 'NEVER')

    await action.callback({ options: { value: 6 } })
    assert.deepEqual(requests, [
      { serial: 'KPA00001', model: '12G-CROSS', field: 'LCDOffTime', value: 6 },
    ])
    assert.equal(device.configuration.controls.find((item) => item.field === 'LCDOffTime').value, 6)
    assert.equal(state.values.cross_control_lcdofftime, '6')
    assert.equal(state.values.cross_control_lcdofftime_label, '30 minutes')
    assert.equal(state.feedbacks.model_control_matches.callback({
      options: { field: 'LCDOffTime', value: '30 minutes' },
    }), true)
    assert.equal(state.values.model_control_status, 'succeeded')

    await action.callback({ options: { value: 7 } })
    assert.deepEqual(requests, [
      { serial: 'KPA00001', model: '12G-CROSS', field: 'LCDOffTime', value: 6 },
      { serial: 'KPA00001', model: '12G-CROSS', field: 'LCDOffTime', value: 7 },
    ])
    assert.equal(device.configuration.controls.find((item) => item.field === 'LCDOffTime').value, 7)
    assert.equal(state.values.cross_control_lcdofftime, '7')
    assert.equal(state.values.cross_control_lcdofftime_label, 'NEVER')
    assert.equal(state.feedbacks.model_control_matches.callback({
      options: { field: 'LCDOffTime', value: 'NEVER' },
    }), true)
    assert.equal(state.values.model_control_status, 'succeeded')
  })
})

test('all mapped DMON-QUAD controls generate Companion actions with mocked change/readback/restore', async () => {
  await exerciseAllModelControls('DMON-QUAD', 'MQD00001', modelControlFixtures.models['DMON-QUAD'], 65)
})
