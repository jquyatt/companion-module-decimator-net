import type {
  CompanionPresetDefinitions, CompanionPresetSection, CompanionSimplePresetDefinition,
} from '@companion-module/base'

// Values are the configuration readback from decimator-net.
export const buttonStates = {
  hx_direct: { model: 'MD-HX', label: 'HDMI output uses HDMI input', field: 'hdmi_output_source', value: 'hdmi_input' },
  hx_scaler: { model: 'MD-HX', label: 'HDMI output uses scaler', field: 'hdmi_output_source', value: 'scaler' },
  lx_sdi: { model: 'MD-LX', label: 'SDI feeds both outputs', field: 'output_mode', value: 'SDI to HDMI and SDI' },
  lx_hdmi: { model: 'MD-LX', label: 'HDMI feeds both outputs', field: 'output_mode', value: 'HDMI to HDMI and SDI' },
  mirror: { model: 'MD-HX', label: 'Scaler image mirrored', field: 'horizontal_flip', value: true },
  invert: { model: 'MD-HX', label: 'Scaler image upside down', field: 'vertical_flip', value: true },
} as const

type StateId = keyof typeof buttonStates
const active = 0x10704d
const offline = 0x39404a

function signal(input: 'hdmi' | 'sdi'): CompanionSimplePresetDefinition {
  const label = input.toUpperCase()
  return {
    type: 'simple', name: label + ' input lock',
    style: { text: label + '\nNO LOCK', size: 14, color: 0xffffff, bgcolor: 0x884300 },
    steps: [], feedbacks: [
      { feedbackId: 'input_locked', options: { input }, style: { text: label + '\nLOCKED', bgcolor: active } },
      { feedbackId: 'device_online', options: {}, isInverted: true, style: { text: label + '\nOFFLINE', bgcolor: offline } },
    ],
  }
}

function control(state: StateId, text: string, actionId: string,
  options: Record<string, string | number>, effect = false): CompanionSimplePresetDefinition {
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
  const presets: CompanionPresetDefinitions = { hdmi_lock: signal('hdmi'), sdi_lock: signal('sdi') }
  const sections: CompanionPresetSection[] = [{ id: 'signals', name: 'Input signals', definitions: ['hdmi_lock', 'sdi_lock'] }]
  if (model === 'MD-HX') {
    presets.hx_direct = control('hx_direct', 'HDMI IN\nto HDMI', 'set_hdmi_output_source', { source: 1 })
    presets.hx_scaler = control('hx_scaler', 'SCALER\nto HDMI', 'set_hdmi_output_source', { source: 2 })
    presets.mirror = control('mirror', 'MIRROR', 'toggle_scaler_flip', { axis: 'horizontal' }, true)
    presets.invert = control('invert', 'UPSIDE\nDOWN', 'toggle_scaler_flip', { axis: 'vertical' }, true)
    sections.push(
      { id: 'hx_routing', name: 'HX monitor routing', definitions: ['hx_direct', 'hx_scaler'] },
      { id: 'hx_demo', name: 'HX scaler demo', description: 'View a scaler output. Tap an effect again to undo it.', definitions: ['mirror', 'invert'] },
    )
  } else if (model === 'MD-LX') {
    presets.lx_sdi = control('lx_sdi', 'SDI IN\nto BOTH', 'set_lx_output_mode', { mode: 2 })
    presets.lx_hdmi = control('lx_hdmi', 'HDMI IN\nto BOTH', 'set_lx_output_mode', { mode: 3 })
    sections.push({ id: 'lx_routing', name: 'LX output routing', definitions: ['lx_sdi', 'lx_hdmi'] })
  }
  return { sections, presets }
}
