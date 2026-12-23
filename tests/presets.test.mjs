import assert from 'node:assert/strict'
import test from 'node:test'
import { buildPresets, buttonStates } from '../dist/presets.js'

test('DMON input lock presets distinguish missing telemetry, unlocked and locked inputs', () => {
  const { presets } = buildPresets('DMON-QUAD')

  for (let input = 1; input <= 4; input += 1) {
    const preset = presets[`input_${input}_lock`]
    assert.ok(preset, `missing SDI ${input} preset`)
    assert.match(preset.style.text, /NO STATUS/)
    assert.deepEqual(
      preset.feedbacks.map(({ feedbackId, options }) => [feedbackId, options.input]),
      [
        ['input_locked', `input_${input}`],
        ['input_unlocked', `input_${input}`],
        ['device_online', undefined],
      ],
    )
  }
})

test('12G-CROSS routing presets use generated write actions and match the service enum names', () => {
  const { sections, presets } = buildPresets('12G-CROSS')
  const section = sections.find((item) => item.id === 'sdi_output')
  assert.deepEqual(section?.definitions, ['cross_sdi_input', 'cross_hdmi_input', 'cross_scaler_output'])

  for (const [id, value, registerName] of [
    ['cross_sdi_input', 0, 'SDI_IN'],
    ['cross_hdmi_input', 1, 'HDMI_IN'],
    ['cross_scaler_output', 2, 'DUC'],
  ]) {
    const preset = presets[id]
    assert.ok(preset, `missing ${id}`)
    assert.deepEqual(preset.steps[0].down[0], { actionId: 'set_cross_so_source', options: { value } })
    assert.deepEqual(preset.feedbacks[0], { feedbackId: 'configuration_matches', options: { state: id },
      style: { text: preset.style.text + '\nACTIVE', bgcolor: 0x10704d } })
    assert.equal(buttonStates[id].value, registerName)
  }
})

test('DMON output presets cover Multi-View and each single-window output', () => {
  const { sections, presets } = buildPresets('DMON-QUAD')
  const section = sections.find((item) => item.id === 'output_select')
  assert.deepEqual(section?.definitions,
    ['dmon_multiview', 'dmon_window_1', 'dmon_window_2', 'dmon_window_3', 'dmon_window_4'])

  for (const [id, value] of [
    ['dmon_multiview', 0], ['dmon_window_1', 1], ['dmon_window_2', 2],
    ['dmon_window_3', 3], ['dmon_window_4', 4],
  ]) {
    const preset = presets[id]
    assert.ok(preset, `missing ${id}`)
    assert.deepEqual(preset.steps[0].down[0], { actionId: 'set_dmon_outputselect', options: { value } })
    assert.equal(preset.feedbacks[0].options.state, id)
  }
})
