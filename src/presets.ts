import type { InstanceBase } from '@companion-module/base'

type PresetDefinitions = Parameters<InstanceBase['setPresetDefinitions']>[1]
type PresetSections = Parameters<InstanceBase['setPresetDefinitions']>[0]
type PresetDefinition = NonNullable<PresetDefinitions[string]>

// Values are the configuration readback from decimator-net.
export const buttonStates = {
  hx_direct: { model: 'MD-HX', label: 'HDMI output uses HDMI input', field: 'hdmi_output_source', value: 'hdmi_input' },
  hx_scaler: { model: 'MD-HX', label: 'HDMI output uses scaler', field: 'hdmi_output_source', value: 'scaler' },
  lx_sdi: { model: 'MD-LX', label: 'SDI feeds both outputs', field: 'output_mode', value: 'SDI to HDMI and SDI' },
  lx_hdmi: { model: 'MD-LX', label: 'HDMI feeds both outputs', field: 'output_mode', value: 'HDMI to HDMI and SDI' },
  cross_sdi_input: { model: '12G-CROSS', label: '12G-CROSS SDI output uses SDI IN', field: 'SO_Source', value: 'SDI_IN' },
  cross_hdmi_input: { model: '12G-CROSS', label: '12G-CROSS SDI output uses HDMI IN', field: 'SO_Source', value: 'HDMI_IN' },
  cross_scaler_output: { model: '12G-CROSS', label: '12G-CROSS SDI output uses Scaler/TPG', field: 'SO_Source', value: 'DUC' },
  dmon_multiview: { model: 'DMON-QUAD', label: 'DMON-QUAD Multi-View output', field: 'OutputSelect', value: 0 },
  dmon_window_1: { model: 'DMON-QUAD', label: 'DMON-QUAD Window 1 output', field: 'OutputSelect', value: 1 },
  dmon_window_2: { model: 'DMON-QUAD', label: 'DMON-QUAD Window 2 output', field: 'OutputSelect', value: 2 },
  dmon_window_3: { model: 'DMON-QUAD', label: 'DMON-QUAD Window 3 output', field: 'OutputSelect', value: 3 },
  dmon_window_4: { model: 'DMON-QUAD', label: 'DMON-QUAD Window 4 output', field: 'OutputSelect', value: 4 },
  mirror: { model: 'MD-HX', label: 'Scaler image mirrored', field: 'horizontal_flip', value: true },
  invert: { model: 'MD-HX', label: 'Scaler image upside down', field: 'vertical_flip', value: true },
} as const

type StateId = keyof typeof buttonStates
const active = 0x10704d
const offline = 0x39404a

function signal(input: 'hdmi' | 'sdi' | 'input_1' | 'input_2' | 'input_3' | 'input_4', overrideLabel?: string, distinguishMissingStatus = false): PresetDefinition {
  const label = overrideLabel ?? (input.startsWith('input_') ? `INPUT ${input.slice(-1)}` : input.toUpperCase())
  return {
    type: 'simple', name: label + ' input lock',
    style: { text: label + (distinguishMissingStatus ? '\nNO STATUS' : '\nNO LOCK'), size: 14, color: 0xffffff, bgcolor: 0x884300 },
    steps: [], feedbacks: [
      { feedbackId: 'input_locked', options: { input }, style: { text: label + '\nLOCKED', bgcolor: active } },
      ...(distinguishMissingStatus ? [
        { feedbackId: 'input_unlocked', options: { input }, style: { text: label + '\nNO LOCK', bgcolor: 0x884300 } },
      ] : []),
      { feedbackId: 'device_online', options: {}, isInverted: true, style: { text: label + '\nOFFLINE', bgcolor: offline } },
    ],
  }
}

function control(state: StateId, text: string, actionId: string,
  options: Record<string, string | number>, effect = false): PresetDefinition {
  return {
    type: 'simple', name: buttonStates[state].label,
    style: { text, size: 14, color: 0xffffff, bgcolor: effect ? 0x632b82 : 0x204969 },
    steps: [{ down: [{ actionId, options }], up: [] }],
    feedbacks: [
      { feedbackId: 'configuration_matches', options: { state },
        style: { text: text + (effect ? '\nON' : '\nACTIVE'), bgcolor: effect ? 0x962766 : active } },
      { feedbackId: 'device_online', options: {}, isInverted: true, style: { bgcolor: offline } },
    ],
  }
}

export function buildPresets(model: string) {
  const presets: PresetDefinitions = {}
  const sections: PresetSections = []
  if (model === 'MD-HX') {
    presets.hdmi_lock = signal('hdmi')
    presets.sdi_lock = signal('sdi')
    sections.push({ id: 'signals', name: 'Input signals', definitions: ['hdmi_lock', 'sdi_lock'] })
    presets.hx_direct = control('hx_direct', 'HDMI IN\nto HDMI', 'set_hdmi_output_source', { source: 1 })
    presets.hx_scaler = control('hx_scaler', 'SCALER\nto HDMI', 'set_hdmi_output_source', { source: 2 })
    presets.mirror = control('mirror', 'MIRROR', 'toggle_scaler_flip', { axis: 'horizontal' }, true)
    presets.invert = control('invert', 'UPSIDE\nDOWN', 'toggle_scaler_flip', { axis: 'vertical' }, true)
    sections.push(
      { id: 'hx_routing', name: 'HX monitor routing', definitions: ['hx_direct', 'hx_scaler'] },
      { id: 'hx_demo', name: 'HX scaler demo', description: 'View a scaler output. Tap an effect again to undo it.', definitions: ['mirror', 'invert'] },
    )
  } else if (model === 'MD-LX') {
    presets.hdmi_lock = signal('hdmi')
    presets.sdi_lock = signal('sdi')
    sections.push({ id: 'signals', name: 'Input signals', definitions: ['hdmi_lock', 'sdi_lock'] })
    presets.lx_sdi = control('lx_sdi', 'SDI IN\nto BOTH', 'set_lx_output_mode', { mode: 2 })
    presets.lx_hdmi = control('lx_hdmi', 'HDMI IN\nto BOTH', 'set_lx_output_mode', { mode: 3 })
    sections.push({ id: 'lx_routing', name: 'LX output routing', definitions: ['lx_sdi', 'lx_hdmi'] })
  } else if (model === '12G-CROSS') {
    presets.input_1_lock = signal('input_1', 'SDI')
    presets.input_2_lock = signal('input_2', 'HDMI')
    presets.input_3_lock = signal('input_3', 'GENLOCK')
    sections.push({ id: 'signals', name: '12G-CROSS input signals', definitions: ['input_1_lock', 'input_2_lock', 'input_3_lock'] })
    presets.cross_sdi_input = control('cross_sdi_input', 'SDI OUT\nSDI IN', 'set_cross_so_source', { value: 0 })
    presets.cross_hdmi_input = control('cross_hdmi_input', 'SDI OUT\nHDMI IN', 'set_cross_so_source', { value: 1 })
    presets.cross_scaler_output = control('cross_scaler_output', 'SDI OUT\nSCALER / TPG', 'set_cross_so_source', { value: 2 })
    sections.push({ id: 'sdi_output', name: '12G-CROSS SDI output source',
      definitions: ['cross_sdi_input', 'cross_hdmi_input', 'cross_scaler_output'] })
  } else if (model === 'DMON-QUAD') {
    presets.device_online = {
      type: 'simple', name: 'DMON-QUAD device status',
      style: { text: 'DMON-QUAD\nOFFLINE', size: 14, color: 0xffffff, bgcolor: offline },
      steps: [], feedbacks: [
        { feedbackId: 'device_online', options: {}, style: { text: 'DMON-QUAD\nONLINE', bgcolor: active } },
      ],
    }
    sections[0] = { id: 'status', name: 'DMON-QUAD status', definitions: ['device_online'] }
    for (const channel of [1, 2, 3, 4] as const) {
      presets[`input_${channel}_lock`] = signal(`input_${channel}`, `SDI ${channel}`, true)
    }
    sections.push({
      id: 'signals', name: 'DMON-QUAD input signals',
      definitions: ['input_1_lock', 'input_2_lock', 'input_3_lock', 'input_4_lock'],
    })
    presets.dmon_multiview = control('dmon_multiview', 'MULTI-VIEW\nOUTPUT', 'set_dmon_outputselect', { value: 0 })
    for (const window of [1, 2, 3, 4] as const) {
      const state = `dmon_window_${window}` as StateId
      presets[state] = control(state, `WINDOW ${window}\nOUTPUT`, 'set_dmon_outputselect', { value: window })
    }
    sections.push({ id: 'output_select', name: 'DMON-QUAD output selection',
      definitions: ['dmon_multiview', 'dmon_window_1', 'dmon_window_2', 'dmon_window_3', 'dmon_window_4'] })
  }
  return { sections, presets }
}
