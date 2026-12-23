import {
  InstanceBase,
  InstanceStatus,
  type SomeCompanionConfigField,
} from '@companion-module/base'

import { buildPresets, buttonStates } from './presets.js'
import { fixtureControls, fixtureId, liveControls, liveId } from './ucp-fixture.js'
import { buildBetaReport } from './beta-report.js'

type Config = { baseUrl: string; serial: string; pollInterval: number; enableLiveBeta?: boolean }
type Secrets = { apiToken?: string }
type Device = {
  serial: string
  model: string
  custom_name?: string
  firmware?: string
  register_version?: string
  online: boolean
  error?: string | null
  observed_at?: string
  last_seen_at?: string
  inputs?: { sdi?: { locked?: boolean; display?: string }; hdmi?: { locked?: boolean; display?: string } }
  input_channels?: { number: number; name?: string; locked?: boolean; display?: string }[]
  configuration?: Record<string, unknown>
}
type ControlWriteState = { status: string; field?: string; started_at?: string; error?: string }
type Snapshot = {
  sampled_at?: string
  discovery_error?: string | null
  devices?: Device[]
  control_writes?: Record<string, ControlWriteState>
}
type ActionOptions = Record<string, unknown>

class ControlRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly outcome?: string,
    readonly controlWrites?: Record<string, ControlWriteState>,
  ) {
    super(message)
  }
}

const SOURCE_CHOICES = [
  { id: 0, label: 'SDI IN' },
  { id: 1, label: 'HDMI IN' },
  { id: 2, label: 'Scaler / TPG' },
]
const HDMI_TYPE_CHOICES = [
  'DVI RGB 4:4:4', 'HDMI RGB 4:4:4, 2 channels', 'HDMI YCbCr 4:4:4, 2 channels',
  'HDMI YCbCr 4:2:2, 2 channels', 'HDMI RGB 4:4:4, 8 channels',
  'HDMI YCbCr 4:4:4, 8 channels', 'HDMI YCbCr 4:2:2, 8 channels',
]
const OVERLAY_TARGET_CHOICES = [
  { id: 0, label: 'SDI IN' }, { id: 1, label: 'HDMI IN' },
  { id: 2, label: 'Scaler / TPG' }, { id: 3, label: 'None' },
]
const LCD_OFF_TIME_CHOICES = [
  '5 seconds', '15 seconds', '30 seconds', '1 minute',
  '5 minutes', '10 minutes', '30 minutes', 'NEVER',
]
const RETURN_TO_STATUS_TIME_CHOICES = [...LCD_OFF_TIME_CHOICES]
const SD_IN_ASPECT_CHOICES = ['4:3', '14:9', '16:9']
const SD_OUT_ASPECT_CHOICES = ['4:3', '14:9', '16:9']
const IN_IMAGE_ASPECT_CHOICES = [
  'Input', '4:3 (1.333)', '14:9 (1.556)', '16:9 (1.778)',
  '256:135 (1.896)', '64:87 (0.736)', '3:4 (0.75)', '1:1 (1)',
  '5:4 (1.25)', '32:25 (1.28)', '192:145 (1.324)', '296:221 (1.339)',
  '960:617 (1.556)', '467:300 (1.557)', '51:32 (1.594)', '307:192 (1.599)',
  '8:5 (1.6)', '5:3 (1.667)', '53:30 (1.767)', '85:48 (1.771)',
  '133:75 (1.773)', '71:40 (1.775)', '932:525 (1.775)', '341:192 (1.776)',
  '683:384 (1.779)', '9:5 (1.8)', '64:35 (1.829)', '72:35 (2.057)',
]
const OUT_IMAGE_ASPECT_CHOICES = [
  'AN or LB or PB', 'AN or CC', 'AN or LC or TC',
  'AN or RC or BC', '16:9', 'Stretch',
]
const GRATICULE_COLOR_CHOICES = [
  'None', 'Black (Transparent 50%)', 'Blue (Transparent 50%)',
  'Green (Transparent 50%)', 'Cyan (Transparent 50%)', 'Red (Transparent 50%)',
  'Magenta (Transparent 50%)', 'Yellow (Transparent 50%)', 'White (Transparent 50%)',
  'Black (Transparent 25%)', 'Blue (Transparent 25%)', 'Green (Transparent 25%)',
  'Cyan (Transparent 25%)', 'Red (Transparent 25%)', 'Magenta (Transparent 25%)',
  'Yellow (Transparent 25%)', 'White (Transparent 25%)', 'Black (Transparent 0%)',
  'Blue (Transparent 0%)', 'Green (Transparent 0%)', 'Cyan (Transparent 0%)',
  'Red (Transparent 0%)', 'Magenta (Transparent 0%)', 'Yellow (Transparent 0%)',
  'White (Transparent 0%)',
]
// Older services expose the raw register byte as the action value. The menu
// has one code at raw 0, then 24 choices at raw 8–31.
const LEGACY_BACKGROUND_CODES = [0, ...Array.from({ length: 24 }, (_, index) => index + 8)]
const HX_ONLY_VARIABLE_KEYS = [
  'sdi_output_source', 'hdmi_output_source', 'scaler_source', 'scaler_reference',
  'scaler_output_format', 'scaler_routed', 'hdmi_output_type', 'overlay_target',
  'output_3g_sdi_level', 'output_1_loop', 'input_1080i_as_psf', 'horizontal_filter',
  'motion_detect_level', 'horizontal_flip', 'vertical_flip', 'auto_save', 'lcd_off_time',
  'return_to_status_time', 'sd_in_aspect', 'sd_out_aspect', 'in_image_aspect',
  'out_image_aspect', 'safe_action_graticule', 'safe_title_graticule',
  'centre_cross_graticule', 'safe_action_graticule_color', 'safe_title_graticule_color',
  'centre_cross_graticule_color', 'outside_safe_action_graticule_color',
  'safe_action_vertical_start_percent', 'safe_action_horizontal_start_percent',
  'safe_action_horizontal_end_percent', 'safe_action_vertical_end_percent',
  'safe_title_horizontal_start_percent', 'safe_title_horizontal_end_percent',
  'safe_title_vertical_start_percent', 'safe_title_vertical_end_percent', 'tpg_enabled',
  'tpg_pattern', 'tpg_pattern_code', 'hdmi_test_audio', 'sdi_test_audio', 'umd_enabled',
  'umd_text', 'umd_text_bytes_hex', 'umd_text_escaped', 'umd_foreground', 'umd_background',
  'input_format_overlay', 'input_format_foreground', 'input_format_background',
  'no_signal_foreground', 'no_signal_background', 'umd_foreground_code',
  'umd_background_code', 'umd_background_option_code', 'input_format_overlay_code',
  'input_format_foreground_code', 'input_format_background_code',
  'input_format_background_option_code', 'aspect_sdi_to_sdi_code',
  'aspect_sdi_to_hdmi_code', 'aspect_hdmi_to_sdi_code', 'aspect_hdmi_to_hdmi_code',
  'hdmi_audio_pairs', 'sdi_audio_pairs', 'audio_meter_groups', 'audio_meter_scale',
  'audio_meter_style', 'audio_meter_combination', 'audio_meter_transparency',
  'audio_meter_bar_scale', 'audio_meter_bar_ballistics', 'audio_meter_float_ballistics',
  'audio_meter_reference_level', 'audio_meter_yellow_start_dbfs',
  'audio_meter_green_start_dbfs', 'audio_meter_bar_thickness', 'audio_meter_margin_percent',
]

function choicesFromLabels(labels: unknown[], values?: number[]): { id: number; label: string }[] {
  return labels.map((label, index) => ({ id: values?.[index] ?? index, label: String(label) }))
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function modelControlVariableValues(configuration: Record<string, unknown>, model: string | undefined): Record<string, string> {
  const prefix = model === '12G-CROSS' ? 'cross' : model === 'DMON-QUAD' ? 'dmon' : undefined
  if (!prefix) return {}
  const values: Record<string, string> = {}
  const controls = Array.isArray(configuration.controls) ? configuration.controls : []
  for (const item of controls) {
    const control = asRecord(item)
    const field = String(control.field ?? '')
    if (!field) continue
    const variable = `${prefix}_control_${field.toLowerCase()}`
    const value = control.value
    values[variable] = String(value ?? '')

    if (control.type === 'select') {
      const options = Array.isArray(control.options) ? control.options : []
      const selected = options.find((option) => String(asRecord(option).value ?? '') === String(value ?? ''))
      values[`${variable}_label`] = selected
        ? String(asRecord(selected).label ?? value ?? '')
        : String(value ?? '')
    } else if (control.type === 'toggle') {
      const enabled = value === true || value === 1 || value === '1' || value === 'true'
      values[`${variable}_label`] = enabled ? 'On' : 'Off'
    } else if (control.type === 'group_toggle') {
      const options = Array.isArray(control.state_options) ? control.state_options : []
      const selected = options.find((option) => String(asRecord(option).value ?? '') === String(value ?? ''))
      values[`${variable}_label`] = selected
        ? String(asRecord(selected).label ?? value ?? '')
        : String(value ?? '')
    }
  }
  return values
}

function umdDiagnostics(configuration: Record<string, unknown>): { bytesHex: string; escapedText: string } {
  const registers = String(configuration.raw_registers_hex ?? '')
  if (registers.length < 0xd0 * 2 || !/^[0-9a-f]+$/i.test(registers)) {
    return { bytesHex: '', escapedText: '' }
  }

  const bytes = registers.slice(0xc0 * 2, 0xd0 * 2).match(/.{2}/g)?.map((byte) => Number.parseInt(byte, 16)) ?? []
  if (bytes.length !== 16) return { bytesHex: '', escapedText: '' }

  let textLength = bytes.length
  while (textLength > 0 && bytes[textLength - 1] === 0x20) textLength -= 1
  const escapedText = bytes.slice(0, textLength).map((byte) => {
    if (byte === 0x5c) return '\\\\'
    if (byte >= 0x20 && byte <= 0x7e) return String.fromCharCode(byte)
    return `\\x${byte.toString(16).padStart(2, '0').toUpperCase()}`
  }).join('')

  return {
    bytesHex: bytes.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(' '),
    escapedText,
  }
}

function labelAt(options: unknown, code: unknown): string {
  if (code === null || code === undefined || code === '') return ''
  const index = Number(code)
  return Array.isArray(options) && Number.isInteger(index) ? String(options[index] ?? '') : ''
}
export default class DecimatorInstance extends InstanceBase {
  private config: Config = { baseUrl: 'http://127.0.0.1:8765', serial: '', pollInterval: 2000 }
  private apiToken = ''
  private snapshot: Snapshot = {}
  private timer?: ReturnType<typeof setInterval>
  private requestInFlight = false
  private pollCompletion: Promise<void> = Promise.resolve()
  private actionChoicesKey = ''
  private serviceReachable = false
  private variableModelKey = ''
  private modelControlQueue: Promise<void> = Promise.resolve()
  private modelControlSequence = 0
  private modelControlActive = false
  private liveControlActive = false
  private liveControlUnknown = false
  private localModelControlHold?: { serial: string; field: string; value: number | string; started_at: string; sequence: number; request_pending?: boolean }

  async init(config: Config, _isFirstInit: boolean, secrets: Secrets): Promise<void> {
    this.config = { ...this.config, ...config }
    this.apiToken = secrets?.apiToken ?? ''
    this.updateFeedbacks()
    this.updateActions()
    this.updateVariableDefinitions()
    await this.poll()
    this.startPolling()
  }

  async configUpdated(config: Config, secrets: Secrets): Promise<void> {
    // Re-arming requires an explicit disable/re-enable and operator inspection.
    if (config.enableLiveBeta !== true && !this.liveControlActive) this.liveControlUnknown = false
    this.config = { ...this.config, ...config }
    this.apiToken = secrets?.apiToken ?? ''
    await this.poll()
    this.startPolling()
  }

  async destroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
  }

  getConfigFields(): SomeCompanionConfigField[] {
    return [
      { type: 'textinput', id: 'baseUrl', label: 'decimator-net URL', default: 'http://127.0.0.1:8765', width: 8 },
      { type: 'textinput', id: 'serial', label: 'Device serial (from decimator-net)', default: '', width: 8 },
      { type: 'secret-text', id: 'apiToken', label: 'Network access passphrase', default: '', width: 8 },
      { type: 'checkbox', id: 'enableLiveBeta', label: 'Enable experimental mapped live USB writes (authorized off-air hardware only; gateway must also opt in)', default: false, width: 12 },
      { type: 'number', id: 'pollInterval', label: 'Status poll interval (ms)', default: 2000, min: 500, max: 10000, width: 4 },
    ]
  }

  private apiHeaders(json = false): Record<string, string> {
    const headers: Record<string, string> = {}
    if (json) headers['Content-Type'] = 'application/json'
    const token = this.apiToken
    if (token) headers.Authorization = `Bearer ${token}`
    return headers
  }

  private selectedDevice(): Device | undefined {
    return this.snapshot.devices?.find((device) => device.serial === this.config.serial)
  }

  private startPolling(): void {
    if (this.timer) clearInterval(this.timer)
    const delay = Math.max(500, Number(this.config.pollInterval) || 2000)
    this.timer = setInterval(() => void this.poll(), delay)
  }

  private poll(): Promise<void> {
    if (this.requestInFlight) return this.pollCompletion
    this.pollCompletion = this.pollOnce()
    return this.pollCompletion
  }

  private async refreshAfterWrite(): Promise<void> {
    // A poll already in flight may contain a snapshot from before the write.
    if (this.requestInFlight) await this.pollCompletion
    await this.poll()
  }

  private async pollOnce(): Promise<void> {
    this.requestInFlight = true
    try {
      const response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/api/status`, { headers: this.apiHeaders(), signal: AbortSignal.timeout(3000) })
      if (!response.ok) throw new Error(`Status request returned HTTP ${response.status}`)
      this.snapshot = await response.json() as Snapshot
      this.resolveLocalModelControlHold()
      this.serviceReachable = true
      this.updateActionsIfDeviceOptionsChanged()
      this.updateVariableDefinitionsIfDeviceModelChanged()
      const device = this.selectedDevice()
      const configuration = device?.configuration ?? {}
      this.setVariableValues(Object.fromEntries(fixtureControls(configuration)
        .map((control) => [fixtureId(control.field), String(control.value ?? '')])))
      this.setVariableValues({
        ucp_live_armed: this.config.enableLiveBeta === true && configuration.ucp_live === true
          && configuration.ucp_fixture !== true && device?.online && !this.liveControlUnknown ? 'yes' : 'no',
        ...Object.fromEntries(liveControls(configuration).map((control) => [liveId(control.field), String(control.value ?? '')])),
      })
      const umdDebug = umdDiagnostics(configuration)
      const meterConfig = asRecord(configuration.audio_meters)
      const graticuleConfig = asRecord(configuration.graticules)
      const aspectCodes = asRecord(configuration.aspect_codes)
      const audioPairs = asRecord(configuration.audio_pairs)
      const backgroundMenuCode = (optionKey: string, rawKey: string) => {
        const optionCode = configuration[optionKey]
        if (optionCode !== null && optionCode !== undefined) return optionCode
        const rawCode = Number(configuration[rawKey])
        return rawCode === 0 ? 0 : rawCode >= 8 && rawCode <= 31 ? rawCode - 7 : undefined
      }
      const online = Boolean(device?.online)
      const optionLabel = (key: string, code: unknown) => labelAt(configuration[key], code)
      const serviceControlWrite = device?.serial
        ? this.snapshot.control_writes?.[device.serial]
        : undefined
      if (device?.online) this.updateStatus(InstanceStatus.Ok)
      else if (this.snapshot.discovery_error) this.updateStatus(InstanceStatus.ConnectionFailure, this.snapshot.discovery_error)
      else this.updateStatus(InstanceStatus.UnknownWarning, device ? 'Selected device is offline' : 'Set a connected device serial')
      this.setVariableValues({
        model: device?.model ?? '', serial: device?.serial ?? '', custom_name: device?.custom_name ?? '',
        firmware: device?.firmware ?? '',
        register_version: device?.register_version ?? '',
        service_error: '',
        discovery_error: String(this.snapshot.discovery_error ?? ''),
        device_error: String(device?.error ?? ''),
        observed_at: device?.observed_at ?? '', last_seen_at: device?.last_seen_at ?? '',
        service_control_write_status: serviceControlWrite?.status ?? 'clear',
        service_control_write_field: serviceControlWrite?.field ?? '',
        service_control_write_started_at: serviceControlWrite?.started_at ?? '',
        service_control_write_error: serviceControlWrite?.error ?? '',
        online: online ? 'yes' : 'no',
        sdi_locked: online && device?.inputs?.sdi?.locked ? 'yes' : 'no',
        sdi_format: device?.inputs?.sdi?.display ?? '',
        hdmi_locked: online && device?.inputs?.hdmi?.locked ? 'yes' : 'no',
        hdmi_format: device?.inputs?.hdmi?.display ?? '',
        input_1_locked: online && device?.input_channels?.find((input) => input.number === 1)?.locked ? 'yes' : 'no',
        input_1_format: device?.input_channels?.find((input) => input.number === 1)?.display ?? '',
        input_2_locked: online && device?.input_channels?.find((input) => input.number === 2)?.locked ? 'yes' : 'no',
        input_2_format: device?.input_channels?.find((input) => input.number === 2)?.display ?? '',
        input_3_locked: online && device?.input_channels?.find((input) => input.number === 3)?.locked ? 'yes' : 'no',
        input_3_format: device?.input_channels?.find((input) => input.number === 3)?.display ?? '',
        genlock_locked: online && device?.input_channels?.find((input) => input.number === 3)?.locked ? 'yes' : 'no',
        genlock_format: device?.input_channels?.find((input) => input.number === 3)?.display ?? '',
        device_state_json: device?.configuration ? JSON.stringify(device.configuration) : '',
        cross_sdi_output_source: String(configuration.SO_Source ?? ''),
        cross_hdmi_output_source: String(configuration.HO_Source ?? ''),
        cross_scaler_output_format: String(configuration.DUCFormat ?? ''),
        cross_scaler_reference: String(configuration.DUC_Ref ?? ''),
        cross_genlock: String(configuration.Genlock ?? ''),
        cross_audio_pairs: JSON.stringify(configuration.audio_pairs ?? {}),
        dmon_output_select: String(configuration.OutputSelect ?? ''),
        dmon_multi_viewer_enabled: String(configuration.OutputMultiViewer ?? ''),
        dmon_output_format: String(configuration.MVFormat ?? ''),
        dmon_layout: String(configuration.MVLayout ?? ''),
        dmon_window_count: String(configuration.NumWindows ?? ''),
        dmon_audio_source: String(configuration.MVAudioSource ?? ''),
        dmon_window_sources: JSON.stringify(configuration.window_sources ?? {}),
        dmon_umd_enabled: JSON.stringify(configuration.umd_enabled ?? {}),
        dmon_umd_text: JSON.stringify(configuration.umd_text ?? {}),
        ...modelControlVariableValues(configuration, device?.model),
        sampled_at: this.snapshot.sampled_at ?? '',
        sdi_output_source: String(configuration.sdi_output_source ?? ''),
        hdmi_output_source: String(configuration.hdmi_output_source ?? ''),
        scaler_source: String(configuration.scaler_source ?? ''),
        scaler_reference: String(configuration.scaler_reference ?? ''),
        scaler_output_format: String(configuration.scaler_output_format ?? ''),
        scaler_routed: configuration.scaler_routed ? 'yes' : 'no',
        lx_output_mode: String(configuration.output_mode ?? ''),
        hdmi_output_type: String(configuration.hdmi_output_type ?? ''),
        overlay_target: String(configuration.overlay_target ?? ''),
        output_3g_sdi_level: configuration.output_3g_b ? 'B' : 'A',
        output_1_loop: configuration.loop_enable ? 'yes' : 'no',
        input_1080i_as_psf: configuration.psf_in_enable ? 'yes' : 'no',
        horizontal_filter: String(configuration.horizontal_filter ?? ''),
        motion_detect_level: String(configuration.motion_detect_level ?? ''),
        horizontal_flip: configuration.horizontal_flip ? 'yes' : 'no',
        vertical_flip: configuration.vertical_flip ? 'yes' : 'no',
        auto_save: configuration.auto_save ? 'yes' : 'no',
        lcd_off_time: String(configuration.lcd_off_time ?? ''),
        return_to_status_time: labelAt(RETURN_TO_STATUS_TIME_CHOICES, configuration.return_to_status_time_code),
        sd_in_aspect: labelAt(SD_IN_ASPECT_CHOICES, aspectCodes.sdi_to_sdi),
        sd_out_aspect: labelAt(SD_OUT_ASPECT_CHOICES, aspectCodes.sdi_to_hdmi),
        in_image_aspect: labelAt(IN_IMAGE_ASPECT_CHOICES, aspectCodes.hdmi_to_sdi),
        out_image_aspect: labelAt(OUT_IMAGE_ASPECT_CHOICES, Number(configuration.out_image_aspect_code)),
        safe_action_graticule: graticuleConfig.safe_action_enabled ? 'yes' : 'no',
        safe_title_graticule: graticuleConfig.safe_title_enabled ? 'yes' : 'no',
        centre_cross_graticule: graticuleConfig.centre_cross_enabled ? 'yes' : 'no',
        safe_action_graticule_color: labelAt(graticuleConfig.safe_action_color_options, graticuleConfig.safe_action_color_code),
        safe_title_graticule_color: labelAt(graticuleConfig.safe_title_color_options, graticuleConfig.safe_title_color_code),
        centre_cross_graticule_color: labelAt(graticuleConfig.centre_cross_color_options, graticuleConfig.centre_cross_color_code),
        outside_safe_action_graticule_color: labelAt(graticuleConfig.outside_safe_action_color_options, graticuleConfig.outside_safe_action_color_code),
        safe_action_vertical_start_percent: String(graticuleConfig.safe_action_vertical_start_percent ?? ''),
        safe_action_horizontal_start_percent: String(graticuleConfig.safe_action_horizontal_start_percent ?? ''),
        safe_action_horizontal_end_percent: String(graticuleConfig.safe_action_horizontal_end_percent ?? ''),
        safe_action_vertical_end_percent: String(graticuleConfig.safe_action_vertical_end_percent ?? ''),
        safe_title_horizontal_start_percent: String(graticuleConfig.safe_title_horizontal_start_percent ?? ''),
        safe_title_horizontal_end_percent: String(graticuleConfig.safe_title_horizontal_end_percent ?? ''),
        safe_title_vertical_start_percent: String(graticuleConfig.safe_title_vertical_start_percent ?? ''),
        safe_title_vertical_end_percent: String(graticuleConfig.safe_title_vertical_end_percent ?? ''),
        tpg_enabled: configuration.tpg_enabled ? 'yes' : 'no',
        tpg_pattern: String(configuration.tpg_pattern ?? ''),
        tpg_pattern_code: String(configuration.tpg_pattern_code ?? ''),
        hdmi_test_audio: String(configuration.hdmi_test_audio ?? ''),
        sdi_test_audio: String(configuration.sdi_test_audio ?? ''),
        umd_enabled: configuration.umd_enabled ? 'yes' : 'no',
        umd_text: String(configuration.umd_text ?? '').trimEnd(),
        umd_text_bytes_hex: umdDebug.bytesHex,
        umd_text_escaped: umdDebug.escapedText,
        umd_foreground: optionLabel('umd_foreground_options', configuration.umd_foreground_code),
        umd_background: optionLabel('umd_background_options', backgroundMenuCode('umd_background_option_code', 'umd_background_code')),
        input_format_overlay: optionLabel('input_format_overlay_options', configuration.input_format_overlay_code),
        input_format_foreground: optionLabel('input_format_foreground_options', configuration.input_format_foreground_code),
        input_format_background: optionLabel('input_format_background_options', backgroundMenuCode('input_format_background_option_code', 'input_format_background_code')),
        no_signal_foreground: optionLabel('no_signal_color_options', configuration.no_signal_foreground_code),
        no_signal_background: optionLabel('no_signal_color_options', configuration.no_signal_background_code),
        umd_foreground_code: String(configuration.umd_foreground_code ?? ''),
        umd_background_code: String(configuration.umd_background_code ?? ''),
        umd_background_option_code: String(configuration.umd_background_option_code ?? ''),
        input_format_overlay_code: String(configuration.input_format_overlay_code ?? ''),
        input_format_foreground_code: String(configuration.input_format_foreground_code ?? ''),
        input_format_background_code: String(configuration.input_format_background_code ?? ''),
        input_format_background_option_code: String(configuration.input_format_background_option_code ?? ''),
        aspect_sdi_to_sdi_code: String(aspectCodes.sdi_to_sdi ?? ''),
        aspect_sdi_to_hdmi_code: String(aspectCodes.sdi_to_hdmi ?? ''),
        aspect_hdmi_to_sdi_code: String(aspectCodes.hdmi_to_sdi ?? ''),
        aspect_hdmi_to_hdmi_code: String(aspectCodes.hdmi_to_hdmi ?? ''),
        hdmi_audio_pairs: Array.isArray(audioPairs.hdmi) ? audioPairs.hdmi.map(String).join(', ') : '',
        sdi_audio_pairs: Array.isArray(audioPairs.sdi) ? audioPairs.sdi.map(String).join(', ') : '',
        audio_meter_groups: Array.isArray(meterConfig.groups_enabled) ? meterConfig.groups_enabled.map((value) => value ? '1' : '0').join(',') : '',
        audio_meter_scale: meterConfig.scale_enabled ? 'yes' : 'no',
        audio_meter_style: labelAt(meterConfig.style_options, meterConfig.style_code),
        audio_meter_combination: labelAt(meterConfig.combination_options, meterConfig.combination_code),
        audio_meter_transparency: labelAt(meterConfig.transparency_options_by_code, meterConfig.transparency_code),
        audio_meter_bar_scale: labelAt(meterConfig.bar_scale_options, meterConfig.bar_scale_code),
        audio_meter_bar_ballistics: labelAt(meterConfig.ballistics_options, meterConfig.bar_ballistics_code),
        audio_meter_float_ballistics: labelAt(meterConfig.ballistics_options, meterConfig.float_ballistics_code),
        audio_meter_reference_level: labelAt(meterConfig.reference_level_options, meterConfig.reference_level_code),
        audio_meter_yellow_start_dbfs: String(meterConfig.yellow_start_dbfs ?? ''),
        audio_meter_green_start_dbfs: String(meterConfig.green_start_dbfs ?? ''),
        audio_meter_bar_thickness: String(meterConfig.bar_thickness ?? ''),
        audio_meter_margin_percent: String(meterConfig.margin_percent ?? ''),
      })
      this.checkFeedbacks('configuration_matches', 'model_control_matches', 'ucp_fixture_matches', 'ucp_live_matches', 'device_online', 'input_locked', 'input_unlocked', 'service_error', 'discovery_error', 'device_error',
        ...fixtureControls(this.selectedDevice()?.configuration).map((control) => fixtureId(control.field) + '_matches'),
        ...liveControls(this.selectedDevice()?.configuration).map((control) => liveId(control.field) + '_matches'))
    } catch (error) {
      this.serviceReachable = false
      this.updateStatus(InstanceStatus.ConnectionFailure, error instanceof Error ? error.message : String(error))
      this.setVariableValues({
        online: 'no', custom_name: '', sdi_locked: 'no', hdmi_locked: 'no', ucp_live_armed: 'no',
        service_error: error instanceof Error ? error.message : String(error),
        discovery_error: '', device_error: '',
      })
      this.checkFeedbacks('configuration_matches', 'model_control_matches', 'ucp_fixture_matches', 'ucp_live_matches', 'device_online', 'input_locked', 'input_unlocked', 'service_error', 'discovery_error', 'device_error',
        ...fixtureControls(this.selectedDevice()?.configuration).map((control) => fixtureId(control.field) + '_matches'),
        ...liveControls(this.selectedDevice()?.configuration).map((control) => liveId(control.field) + '_matches'))
    } finally {
      this.requestInFlight = false
    }
  }

  private async post(path: string, payload: Record<string, unknown>, timeoutMs = 5000): Promise<unknown> {
    if (!this.config.serial) throw new Error('Set a device serial in the connection configuration')
    const options: RequestInit = {
      method: 'POST',
      headers: this.apiHeaders(true),
      body: JSON.stringify({ serial: this.config.serial, ...payload }),
    }
    if (timeoutMs > 0) options.signal = AbortSignal.timeout(timeoutMs)
    const response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}${path}`, options)
    const result = await response.json() as Device & {
      error?: string
      detail?: string
      outcome?: string
      control_writes?: Record<string, ControlWriteState>
    }
    if (path === '/api/model/control') {
      this.setVariableValues({
        model_control_http_status: String(response.status),
        model_control_service_outcome: result.outcome ?? (response.ok ? 'http_success' : 'http_error'),
        model_control_service_detail: String(result.detail ?? ''),
        model_control_response_at: new Date().toISOString(),
      })
    }
    if (result.control_writes) {
      this.snapshot.control_writes = result.control_writes
      const selectedWrite = result.control_writes[this.config.serial]
      if (selectedWrite) {
        this.setVariableValues({
          service_control_write_status: selectedWrite.status ?? 'unknown',
          service_control_write_field: selectedWrite.field ?? '',
          service_control_write_started_at: selectedWrite.started_at ?? '',
          service_control_write_error: selectedWrite.error ?? '',
        })
      }
    }
    if (!response.ok) {
      throw new ControlRequestError(
        [result.error, result.detail].filter(Boolean).join(': ')
          || `Control request returned HTTP ${response.status}`,
        response.status,
        result.outcome,
        result.control_writes,
      )
    }
    this.snapshot.devices = (this.snapshot.devices ?? []).map((device) => device.serial === this.config.serial ? (result as unknown as Device) : device)
    await this.refreshAfterWrite()
    return result
  }

  private async changeFixture(field: string, value: string): Promise<void> {
    if (!this.serviceReachable || !this.selectedDevice()?.online
      || this.selectedDevice()?.configuration?.ucp_fixture !== true) {
      throw new Error('Offline UCP fixture is unavailable')
    }
    const response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/api/ucp/fixture/control`, {
      method: 'POST', headers: this.apiHeaders(true),
      body: JSON.stringify({ serial: this.config.serial, field, value }),
      signal: AbortSignal.timeout(3000),
    })
    const result = await response.json() as { error?: string }
    if (!response.ok) throw new Error(result.error ?? 'Fixture change failed')
    await this.refreshAfterWrite()
    const observed = fixtureControls(this.selectedDevice()?.configuration).find((item) => item.field === field)
    if (!this.serviceReachable || observed?.value !== value) throw new Error('Fixture readback did not match')
  }

  private async changeLive(field: string, value: string, bound: { serial: string; model: string; registerVersion: string; baseUrl: string }): Promise<void> {
    const fail = (message: string): never => {
      this.setVariableValues({ ucp_live_write_status: 'blocked', ucp_live_write_error: message })
      throw new Error(message)
    }
    if (this.liveControlActive || this.modelControlActive || this.liveControlUnknown
      || this.serverModelControlBlock() || this.localModelControlBlock())
      return fail('A control request is active or its outcome is unknown. Inspect the device before explicitly re-arming.')
    if (this.config.enableLiveBeta !== true || this.config.serial !== bound.serial
      || this.config.baseUrl !== bound.baseUrl) return fail('Live beta is not armed for this connection')
    this.liveControlActive = true
    let sent = false
    try {
      // Re-read status, never use a cached action default as the write baseline.
      await this.refreshAfterWrite()
      const device = this.selectedDevice()
      const observed = Date.parse(device?.observed_at ?? '')
      const age = Date.now() - observed
      if (!this.serviceReachable || !device?.online || this.config.enableLiveBeta !== true
        || this.config.baseUrl !== bound.baseUrl || device.serial !== bound.serial
        || device.model !== bound.model || !bound.registerVersion
        || device.register_version !== bound.registerVersion
        || !Number.isFinite(observed) || age > Math.max(15_000, (Number(this.config.pollInterval) || 2000) * 5)
        || age < -30_000 || this.serverModelControlBlock() || this.localModelControlBlock())
        return fail('Fresh model/register-version readback unavailable; no live write sent')
      const control = liveControls(device.configuration).find((item) => item.field === field)
      if (!control?.editable || !control.live_testable || control.value === null
        || (control.type === 'select' && !control.options.some((o) => o.value === value)))
        return fail('Field/value is not in the current gateway live-test whitelist')
      if (control.value === value) {
        this.setVariableValues({ ucp_live_write_status: 'unchanged', ucp_live_write_error: '', ucp_live_write_field: field,
          ucp_live_write_baseline: control.value, ucp_live_write_requested: value, ucp_live_write_observed: control.value, ucp_live_write_restore_status: 'not-needed' })
        return
      }
      this.setVariableValues({ ucp_live_write_status: 'running', ucp_live_write_error: '', ucp_live_write_field: field,
        ucp_live_write_baseline: control.value, ucp_live_write_requested: value, ucp_live_write_observed: '', ucp_live_write_restore_status: '' })
      // No client-side abort or automatic retry of a physical request.
      sent = true
      const response = await fetch(`${bound.baseUrl.replace(/\/$/, '')}/api/ucp/live/control`, {
        method: 'POST', headers: this.apiHeaders(true),
        body: JSON.stringify({ serial: bound.serial, field, baseline: control.value, value, register_version: bound.registerVersion }),
      })
      const result = await response.json() as { error?: string; detail?: string; outcome?: string; readback?: unknown;
        restore_status?: string; report?: { readback?: unknown; restore_status?: string } }
      const reported = result.report ?? result
      this.setVariableValues({ ucp_live_write_observed: String(reported.readback ?? ''),
        ucp_live_write_restore_status: String(reported.restore_status ?? '') })
      if (!response.ok) throw new Error([result.error, result.detail, result.outcome].filter(Boolean).join(': ') || `HTTP ${response.status}`)
      await this.refreshAfterWrite()
      const current = this.selectedDevice()
      const readback = liveControls(current?.configuration).find((item) => item.field === field)
      if (!this.serviceReachable || !current?.online || current.serial !== bound.serial
        || current.model !== bound.model || current.register_version !== bound.registerVersion
        || readback?.value !== value)
        throw new Error('Live write response was successful but refreshed readback did not match')
      this.setVariableValues({ ucp_live_write_status: 'readback-matched', ucp_live_write_error: '',
        ucp_live_write_observed: readback.value })
    } catch (cause) {
      if (sent) {
        this.liveControlUnknown = true
        this.setVariableValues({ ucp_live_armed: 'no', ucp_live_write_status: 'inspect-before-rearm',
          ucp_live_write_error: String(cause instanceof Error ? cause.message : cause) })
        await this.refreshAfterWrite()
        const reread = this.selectedDevice()
        if (this.serviceReachable && reread?.online && reread.serial === bound.serial
          && reread.model === bound.model && reread.register_version === bound.registerVersion) {
          const observed = liveControls(reread.configuration).find((item) => item.field === field)?.value
          if (observed !== null && observed !== undefined) this.setVariableValues({ ucp_live_write_observed: observed })
        }
      }
      throw cause
    } finally {
      this.liveControlActive = false
    }
  }

  private serverModelControlBlock(): { status: 'pending' | 'unknown'; message: string } | undefined {
    const blocked = Object.entries(this.snapshot.control_writes ?? {})
      .find(([, state]) => state.status === 'pending' || state.status === 'unknown')
    if (!blocked) return undefined
    return blocked[1].status === 'pending'
      ? { status: 'pending', message: 'A Decimator control request is still pending. Do not retry until fresh device readback arrives.' }
      : { status: 'unknown', message: 'A Decimator control outcome is unknown. Do not retry until fresh device readback arrives.' }
  }

  private resolveLocalModelControlHold(): void {
    const hold = this.localModelControlHold
    if (!hold || hold.request_pending || this.serverModelControlBlock()) return
    const device = this.snapshot.devices?.find((item) => item.serial === hold.serial)
    const startedAt = Date.parse(hold.started_at)
    const observedAt = Date.parse(device?.observed_at ?? '')
    if (!device?.online || !Number.isFinite(startedAt) || observedAt <= startedAt) return
    const controls = (device.configuration?.controls ?? []) as { field?: string; value?: unknown }[]
    const readback = controls.find((item) => item.field === hold.field)
    if (!readback || !Object.prototype.hasOwnProperty.call(readback, 'value')) return
    this.localModelControlHold = undefined
    if (hold.sequence !== this.modelControlSequence) return
    const matches = String(readback.value) === String(hold.value)
    this.setVariableValues({
      model_control_status: matches ? 'succeeded' : 'failed',
      model_control_error: matches
        ? ''
        : `Fresh readback for ${hold.field} is ${String(readback.value)}; requested ${String(hold.value)} was not confirmed.`,
    })
  }

  private localModelControlBlock(): { status: 'pending' | 'unknown'; message: string } | undefined {
    if (!this.localModelControlHold) return undefined
    return {
      status: 'unknown',
      message: `The outcome for ${this.localModelControlHold.field} is unknown. Do not retry until fresh device readback arrives.`,
    }
  }

  private modelControlDeviceBlock(model: string): { status: 'failed'; message: string } | undefined {
    const device = this.selectedDevice()
    if (!device || device.model !== model) {
      return { status: 'failed', message: `Selected ${model} device readback is unavailable; no control request was sent.` }
    }
    if (!device.online) {
      return { status: 'failed', message: `Selected ${model} device is offline; no control request was sent.` }
    }

    const observedAt = Date.parse(device.observed_at ?? '')
    const pollInterval = Math.max(500, Number(this.config.pollInterval) || 2000)
    const maxAge = Math.max(15_000, pollInterval * 5)
    const age = Date.now() - observedAt
    if (!Number.isFinite(observedAt) || age > maxAge || age < -30_000) {
      return {
        status: 'failed',
        message: `Selected ${model} readback is stale or missing; no control request was sent.`,
      }
    }
    return undefined
  }

  private modelControlReadbackOutcome(
    deviceValue: unknown,
    startedAt: string,
    field: string,
    value: number | string,
  ): 'matched' | 'mismatched' | 'unknown' {
    const device = asRecord(deviceValue)
    const started = Date.parse(startedAt)
    const observed = Date.parse(String(device.observed_at ?? ''))
    if (device.online !== true || !Number.isFinite(started) || !Number.isFinite(observed) || observed <= started) return 'unknown'
    const configuration = asRecord(device.configuration)
    const controls = Array.isArray(configuration.controls) ? configuration.controls as { field?: string; value?: unknown }[] : []
    const readback = controls.find((item) => item.field === field)
    if (!readback || !Object.prototype.hasOwnProperty.call(readback, 'value')) return 'unknown'
    return String(readback.value) === String(value) ? 'matched' : 'mismatched'
  }

  private queueModelControl(model: string, field: string, value: number | string): Promise<void> {
    const blocked = this.serverModelControlBlock() ?? this.localModelControlBlock() ?? this.modelControlDeviceBlock(model)
    if (this.modelControlActive || this.liveControlActive || this.liveControlUnknown || blocked) {
      this.setVariableValues({
        model_control_status: blocked?.status ?? 'pending',
        model_control_field: field,
        model_control_error: blocked?.message ?? 'A control request is still running. Do not retry until fresh device readback arrives.',
      })
      return Promise.resolve()
    }
    const sequence = ++this.modelControlSequence
    this.modelControlActive = true
    this.setVariableValues({
      model_control_status: 'queued',
      model_control_field: field,
      model_control_requested_value: String(value),
      model_control_started_at: '',
      model_control_http_status: '',
      model_control_service_outcome: '',
      model_control_service_detail: '',
      model_control_response_at: '',
      model_control_error: '',
    })
    const operation = this.modelControlQueue.then(async () => {
      const queuedBlock = this.serverModelControlBlock() ?? this.localModelControlBlock() ?? this.modelControlDeviceBlock(model)
      if (queuedBlock) {
        if (sequence === this.modelControlSequence) {
          this.setVariableValues({
            model_control_status: queuedBlock.status,
            model_control_error: queuedBlock.message,
          })
        }
        return
      }
      if (sequence === this.modelControlSequence) {
        this.setVariableValues({ model_control_status: 'running' })
      }
      const startedAt = new Date().toISOString()
      if (sequence === this.modelControlSequence) {
        this.setVariableValues({ model_control_started_at: startedAt })
      }
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined
      try {
        // Do not abort a physical USB request on a client-side timeout: the
        // server may still apply it after the client stops waiting.
        const request = this.post('/api/model/control', { model, field, value }, 0).then(
          (readback) => ({ kind: 'complete' as const, readback }),
          (error: unknown) => ({ kind: 'error' as const, error }),
        )
        const timeout = new Promise<{ kind: 'timeout' }>((resolve) => {
          timeoutHandle = setTimeout(() => resolve({ kind: 'timeout' }), 240000)
        })
        const result = await Promise.race([request, timeout])
        if (result.kind === 'timeout') {
          this.localModelControlHold = { serial: this.config.serial, field, value, started_at: startedAt, sequence, request_pending: true }
          if (sequence === this.modelControlSequence) {
            this.setVariableValues({
              model_control_status: 'unknown',
              model_control_service_outcome: 'waiting_for_response',
              model_control_error: `No response for ${field}; outcome unknown. Do not retry until fresh device readback arrives.`,
            })
          }
          // Keep observing this same request. It is never automatically sent again.
          void request.then(() => {
            if (this.localModelControlHold?.sequence === sequence) this.localModelControlHold.request_pending = false
            this.resolveLocalModelControlHold()
          })
          return
        }
        if (result.kind === 'error') throw result.error
        const readbackOutcome = this.modelControlReadbackOutcome(result.readback, startedAt, field, value)
        if (sequence === this.modelControlSequence) {
          if (readbackOutcome === 'matched') {
            this.setVariableValues({ model_control_status: 'succeeded', model_control_error: '' })
          } else if (readbackOutcome === 'mismatched') {
            const device = asRecord(result.readback)
            const controls = Array.isArray(asRecord(device.configuration).controls)
              ? asRecord(device.configuration).controls as { field?: string; value?: unknown }[]
              : []
            const observed = controls.find((item) => item.field === field)?.value
            this.setVariableValues({
              model_control_status: 'failed',
              model_control_error: `Fresh readback for ${field} is ${String(observed)}; requested ${String(value)} was not confirmed.`,
            })
          } else {
            this.localModelControlHold = { serial: this.config.serial, field, value, started_at: startedAt, sequence }
            this.setVariableValues({
              model_control_status: 'unknown',
              model_control_error: `The request returned without fresh readback for ${field}. Do not retry until fresh device readback arrives.`,
            })
            this.resolveLocalModelControlHold()
          }
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        const knownRejection = error instanceof ControlRequestError
          && error.status >= 400 && error.status < 500 && !error.outcome
        if (!(error instanceof ControlRequestError)) {
          this.setVariableValues({
            model_control_http_status: 'no_response',
            model_control_service_outcome: 'transport_error',
            model_control_service_detail: message,
            model_control_response_at: new Date().toISOString(),
          })
        }
        if (!knownRejection) {
          this.localModelControlHold ||= { serial: this.config.serial, field, value, started_at: startedAt, sequence }
        }
        if (sequence === this.modelControlSequence) {
          this.setVariableValues({
            model_control_status: knownRejection ? 'failed' : 'unknown',
            model_control_error: knownRejection ? message : `${message}. Outcome unknown; do not retry until fresh device readback arrives.`,
          })
        }
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle)
        this.modelControlActive = false
      }
    })
    this.modelControlQueue = operation.catch(() => undefined)
    return operation
  }

  private async exportProfile(): Promise<void> {
    if (!this.config.serial) {
      const error = 'Set a device serial in the connection configuration'
      this.setVariableValues({ profile_export_json: '', profile_export_result: 'Profile not exported', profile_export_error: error })
      throw new Error(error)
    }
    try {
      const serial = encodeURIComponent(this.config.serial)
      const response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/api/profile/export?serial=${serial}`, {
        headers: this.apiHeaders(),
        signal: AbortSignal.timeout(10000),
      })
      const profile = await response.json() as { steps?: unknown[]; warnings?: string[]; error?: string }
      if (!response.ok) throw new Error(profile.error ?? `Profile export returned HTTP ${response.status}`)
      if (!Array.isArray(profile.steps)) throw new Error('Service returned an invalid configuration profile')
      const warnings = Array.isArray(profile.warnings) && profile.warnings.length > 0
        ? `; ${profile.warnings.join('; ')}`
        : ''
      this.setVariableValues({
        profile_export_json: JSON.stringify(profile, null, 2),
        profile_export_result: `Exported ${profile.steps.length} profile step(s) from ${this.config.serial}${warnings}`,
        profile_export_error: '',
      })
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause)
      this.setVariableValues({ profile_export_json: '', profile_export_result: 'Profile export failed', profile_export_error: error })
      throw new Error(error)
    }
  }

  private async loadObservedDefaultsProfile(model: 'MD-HX' | 'MD-LX'): Promise<void> {
    if (!this.config.serial) {
      const error = 'Set a device serial in the connection configuration'
      this.setVariableValues({
        observed_defaults_profile_json: '',
        observed_defaults_profile_result: 'Built-in profile not loaded',
        observed_defaults_profile_error: error,
      })
      throw new Error(error)
    }
    if (this.selectedDevice()?.model !== model) {
      const error = `The observed defaults profile is only for an ${model}`
      this.setVariableValues({
        observed_defaults_profile_json: '',
        observed_defaults_profile_result: 'Built-in profile not loaded',
        observed_defaults_profile_error: error,
      })
      throw new Error(error)
    }
    try {
      const profilePath = model === 'MD-HX'
        ? '/md-hx-observed-defaults.json'
        : '/md-lx-observed-defaults.json'
      const response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}${profilePath}`, {
        signal: AbortSignal.timeout(10000),
      })
      const profile = await response.json() as { model?: string; steps?: unknown[]; error?: string }
      if (!response.ok) throw new Error(profile.error ?? `Profile request returned HTTP ${response.status}`)
      if (profile.model !== model || !Array.isArray(profile.steps)) {
        throw new Error(`Service returned an invalid observed ${model} defaults profile`)
      }
      this.setVariableValues({
        observed_defaults_profile_json: JSON.stringify(profile, null, 2),
        observed_defaults_profile_result: `Loaded ${profile.steps.length} mapped settings for ${this.config.serial}; no converter settings were changed`,
        observed_defaults_profile_error: '',
      })
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause)
      this.setVariableValues({
        observed_defaults_profile_json: '',
        observed_defaults_profile_result: 'Built-in profile load failed',
        observed_defaults_profile_error: error,
      })
      throw new Error(error)
    }
  }

  private async applyProfile(profileJson: string): Promise<void> {
    if (!this.config.serial) {
      const error = 'Set a device serial in the connection configuration'
      this.setVariableValues({ profile_apply_result: 'Profile not applied', profile_apply_error: error })
      throw new Error(error)
    }
    let profile: unknown
    try { profile = JSON.parse(profileJson) as unknown }
    catch {
      const error = 'Profile is not valid JSON'
      this.setVariableValues({ profile_apply_result: 'Profile not applied', profile_apply_error: error })
      throw new Error(error)
    }
    let response: Response
    let result: { ok?: boolean; applied?: { control: string; ok: boolean }[]; error?: string; failed_step?: number }
    try {
      response = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/api/profile/apply`, {
        method: 'POST',
        headers: this.apiHeaders(true),
        body: JSON.stringify({ serial: this.config.serial, profile }),
        signal: AbortSignal.timeout(180000),
      })
      result = await response.json() as typeof result
    } catch (cause) {
      const error = cause instanceof Error ? cause.message : String(cause)
      this.setVariableValues({ profile_apply_result: 'Profile request failed', profile_apply_error: error })
      throw new Error(error)
    }
    const applied = Array.isArray(result.applied) ? result.applied : []
    if (!response.ok || !result.ok) {
      const error = result.error ?? `Profile request returned HTTP ${response.status}`
      const summary = `${applied.length} profile step(s) applied${result.failed_step === undefined ? '' : `; failed at step ${result.failed_step + 1}`}`
      this.setVariableValues({ profile_apply_result: summary, profile_apply_error: error })
      throw new Error(`${error} (${summary})`)
    }
    this.setVariableValues({
      profile_apply_result: `Applied ${applied.length} profile step(s) to ${this.config.serial}`,
      profile_apply_error: '',
    })
    await this.refreshAfterWrite()
  }

  private updateActionsIfDeviceOptionsChanged(): void {
    const device = this.selectedDevice()
    const config = device?.configuration
    const patterns = Array.isArray(config?.tpg_pattern_options) ? config.tpg_pattern_options : []
    const formats = Array.isArray(config?.scaler_output_format_options) ? config.scaler_output_format_options : []
    const tones = Array.isArray(config?.test_audio_options) ? config.test_audio_options : []
    const audioPairOptions = Array.isArray(config?.audio_pair_options) ? config.audio_pair_options : []
    const noSignalColorOptions = Array.isArray(config?.no_signal_color_options) ? config.no_signal_color_options : []
    const meters = asRecord(config?.audio_meters)
    const choiceData = [
      fixtureControls(config).map(({ field, label, type, editable, options }) => ({ field, label, type, editable, options })),
      [this.config.enableLiveBeta === true, this.config.baseUrl, device?.serial, device?.register_version,
        liveControls(config).map(({ field, label, type, editable, live_testable, options }) => ({ field, label, type, editable, live_testable, options }))],
      config?.horizontal_filter_options,
      config?.umd_foreground_options,
      config?.umd_background_options,
      config?.input_format_overlay_options,
      config?.input_format_foreground_options,
      config?.input_format_background_options,
      Number.isInteger(config?.umd_background_option_code) && Number.isInteger(config?.input_format_background_option_code),
      audioPairOptions,
      noSignalColorOptions,
      meters.style_options, meters.combination_options, meters.bar_scale_options,
      meters.ballistics_options, meters.reference_level_options, meters.transparency_options_by_code,
      (Array.isArray(config?.controls) ? config.controls : []).map((item) => {
        const control = asRecord(item)
        return { field: control.field, label: control.label, area: control.area, type: control.type,
          options: control.options, state_options: control.state_options, actions: control.actions,
          min: control.min, max: control.max, maxLength: control.maxLength }
      }),
    ]
    const model = device?.model ?? ''
    const key = JSON.stringify([model, patterns, formats, tones, choiceData])
    if (key === this.actionChoicesKey) return
    this.actionChoicesKey = key
    this.updateActions(
      patterns.map((label, id) => ({ id, label: String(label) })),
      formats.map((label, id) => ({ id, label: String(label) })),
      tones.map((label, id) => ({ id, label: String(label) })),
      audioPairOptions.map((label, id) => ({ id, label: String(label).replaceAll('_', ' ') })),
      noSignalColorOptions.map((label, id) => ({ id, label: String(label) })),
      model,
      Number.isInteger(config?.umd_background_option_code) && Number.isInteger(config?.input_format_background_option_code),
      Array.isArray(config?.controls) ? config.controls.map(asRecord) : [],
    )
    this.updateFeedbacks(model, Array.isArray(config?.controls) ? config.controls.map(asRecord) : [])
  }

  private updateActions(
    tpgChoices: { id: number; label: string }[] = [],
    formatChoices: { id: number; label: string }[] = [],
    audioChoices: { id: number; label: string }[] = [],
    audioPairChoices: { id: number; label: string }[] = [],
    noSignalColorChoices: { id: number; label: string }[] = [],
    selectedModel = '',
    backgroundMenuCodesAvailable = false,
    modelControls: Record<string, unknown>[] = [],
  ): void {
    const actions: Record<string, unknown> = {}
    const reportFields = [
      ['candidate_version', 'Candidate version', '0.2.0b78'], ['wheel_sha256', 'Wheel SHA-256', ''],
      ['model_prefix', 'Model prefix', ''], ['hardware_revision', 'Hardware revision', ''],
      ['firmware', 'Firmware (blank uses selected device)', ''], ['ucp_version', 'Stock UCP version', ''],
      ['control', 'Control label', ''], ['menu_option', 'Menu option', ''], ['baseline', 'Baseline', ''],
      ['requested', 'Requested value', ''], ['expected', 'Expected result', ''], ['observed', 'Observed result', ''],
      ['independent_evidence', 'Independent evidence reference (redact identifiers)', ''],
      ['reproduction', 'Reproduction steps', ''],
    ]
    actions.prepare_hardware_beta_report = {
      name: 'Prepare hardware beta report JSON (local)',
      options: [
        ...reportFields.map(([id, label, value]) => ({ id, type: 'textinput', label, default: value })),
        { id: 'restore', type: 'dropdown', label: 'Restore', default: 'not-tested',
          choices: ['not-tested', 'exact', 'failed'].map((id) => ({ id, label: id })) },
        { id: 'result', type: 'dropdown', label: 'Result', default: 'not-tested',
          choices: ['not-tested', 'inconclusive', 'pass', 'fail'].map((id) => ({ id, label: id })) },
      ],
      callback: async (event: { options: ActionOptions }) => {
        try {
          const report = buildBetaReport(event.options, this.selectedDevice()?.firmware)
          this.setVariableValues({ beta_report_json: JSON.stringify(report, null, 2), beta_report_error: '' })
        } catch (error) {
          this.setVariableValues({ beta_report_json: '', beta_report_error: String(error) })
        }
      },
    }
    const fixture = this.selectedDevice()?.configuration
    if (fixture?.ucp_fixture === true) {
      for (const control of fixtureControls(fixture)) {
        if (!control.editable) continue
        const options = control.type === 'text'
          ? [{ id: 'value', type: 'textinput', label: control.label, default: control.value ?? '' }]
          : [{ id: 'value', type: 'dropdown', label: control.label, default: control.value ?? '',
              choices: control.options.map((item) => ({ id: item.value, label: item.label })) }]
        actions[fixtureId(control.field)] = {
          name: `UCP fixture · ${control.label}`, options,
          callback: async (event: { options: ActionOptions }) => {
            await this.changeFixture(control.field, String(event.options.value ?? ''))
          },
        }
      }
      this.setActionDefinitions(actions as never)
      const { sections, presets } = buildPresets('')
      this.setPresetDefinitions(sections, presets)
      return
    }
    const liveDevice = this.selectedDevice()
    if (this.config.enableLiveBeta === true && liveDevice?.register_version) {
      const bound = { serial: liveDevice.serial, model: liveDevice.model,
        registerVersion: liveDevice.register_version, baseUrl: this.config.baseUrl }
      for (const control of liveControls(liveDevice.configuration)) {
        if (!control.editable || !control.live_testable) continue
        const options = control.type === 'text'
          ? [{ id: 'value', type: 'textinput', label: control.label, default: control.value ?? '' }]
          : [{ id: 'value', type: 'dropdown', label: control.label, default: control.value ?? '',
              choices: control.options.map((item) => ({ id: item.value, label: item.label })) }]
        actions[liveId(control.field)] = {
          name: `LIVE hardware beta (off-air) · ${control.label}`, options,
          callback: async (event: { options: ActionOptions }) =>
            this.changeLive(control.field, String(event.options.value ?? ''), bound),
        }
      }
    }
    if (selectedModel === 'MD-HX' || selectedModel === 'MD-LX') {
      actions.export_configuration_profile = {
        name: 'Export current configuration profile (JSON)',
        options: [],
        callback: async () => this.exportProfile(),
      }
      actions.apply_configuration_profile = {
        name: 'Apply configuration profile (JSON)',
        options: [{ id: 'profile', type: 'textinput', label: 'Profile JSON', default: '', expressionDescription: 'Choose this connection’s observed_defaults_profile_json variable or an exported profile variable.' }],
        callback: async (event: { options: ActionOptions }) => this.applyProfile(String(event.options.profile ?? '')),
      }
    }
    if (selectedModel === 'MD-HX' || selectedModel === 'MD-LX') {
      const model = selectedModel
      const actionId = model === 'MD-HX'
        ? 'load_observed_hx_defaults_profile'
        : 'load_observed_lx_defaults_profile'
      actions[actionId] = {
        name: `Load observed ${model} defaults profile (JSON)`,
        options: [],
        callback: async () => this.loadObservedDefaultsProfile(model),
      }
    }
    const configuration = this.selectedDevice()?.configuration ?? {}
    const meterConfig = asRecord(configuration.audio_meters)
    const enumAction = (name: string, path: string, payloadKey: string, labels: unknown[], values?: number[]) => ({
      name,
      options: [{ id: 'value', type: 'dropdown', label: 'Value', default: values?.[0] ?? 0, choices: choicesFromLabels(labels, values) }],
      callback: async (event: { options: ActionOptions }) => this.post(path, { [payloadKey]: Number(event.options.value) }),
    })
    const checkboxAction = (name: string, path: string) => ({
      name,
      options: [{ id: 'enabled', type: 'checkbox', label: 'Enabled', default: false }],
      callback: async (event: { options: ActionOptions }) => this.post(path, { enabled: Number(Boolean(event.options.enabled)) }),
    })
    if (selectedModel === '12G-CROSS' || selectedModel === 'DMON-QUAD') {
      for (const control of modelControls) {
        const field = String(control.field ?? '')
        const label = String(control.label ?? field)
        const type = String(control.type ?? '')
        if (!field || !['select', 'toggle', 'number', 'text', 'group_toggle'].includes(type)) continue
        const id = `set_${selectedModel === '12G-CROSS' ? 'cross' : 'dmon'}_${field.toLowerCase()}`
        if (type === 'group_toggle') {
          const groupActions = Array.isArray(control.actions) ? control.actions.map(asRecord) : []
          for (const groupAction of groupActions) {
            const actionId = String(groupAction.id ?? '')
            if (!actionId) continue
            actions[`${id}_${actionId}`] = {
              name: `Set ${selectedModel} ${label}: ${String(groupAction.label ?? actionId)}`,
              options: [],
              callback: async () => this.queueModelControl(selectedModel,
                field, Number(groupAction.value)),
            }
          }
          continue
        }
        let options: Record<string, unknown>[]
        if (type === 'select') {
          const choices = Array.isArray(control.options) ? control.options.map((entry) => {
            const option = asRecord(entry)
            return { id: Number(option.value), label: String(option.label ?? option.value) }
          }) : []
          if (choices.length === 0) continue
          options = [{ id: 'value', type: 'dropdown', label, default: Number(control.value ?? choices[0].id), choices }]
        } else if (type === 'toggle') {
          options = [{ id: 'value', type: 'checkbox', label, default: Boolean(control.value) }]
        } else if (type === 'number') {
          options = [{ id: 'value', type: 'number', label, default: Number(control.value ?? control.min ?? 0),
            min: Number(control.min ?? 0), max: Number(control.max ?? 255), step: Number(control.step ?? 1) }]
        } else {
          options = [{ id: 'value', type: 'textinput', label, default: String(control.value ?? '') }]
        }
        actions[id] = {
          name: `Set ${selectedModel} ${label}`,
          options,
          callback: async (event: { options: ActionOptions }) => {
            const raw = event.options.value
            const value = type === 'toggle' ? Number(Boolean(raw)) : type === 'text' ? String(raw ?? '') : Number(raw)
            // USB over VirtualHere can take tens of seconds to write and verify.
            await this.queueModelControl(selectedModel, field, value)
          },
        }
      }
    }
    if (selectedModel === 'MD-HX') Object.assign(actions, {
      set_sdi_output_source: {
        name: 'Set HX SDI output source', options: [{ id: 'source', type: 'dropdown', label: 'Source', default: 2, choices: SOURCE_CHOICES }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/sdi-output-source', { source: Number(event.options.source) }),
      },
      set_hdmi_output_source: {
        name: 'Set HX HDMI output source', options: [{ id: 'source', type: 'dropdown', label: 'Source', default: 2, choices: SOURCE_CHOICES }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/hdmi-output-source', { source: Number(event.options.source) }),
      },
      set_scaler_source: {
        name: 'Set HX scaler source', options: [{ id: 'source', type: 'dropdown', label: 'Source', default: 1, choices: SOURCE_CHOICES.slice(0, 2) }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/scaler-source', { source: Number(event.options.source) }),
      },
      set_scaler_reference: {
        name: 'Set HX scaler reference', options: [{ id: 'reference', type: 'dropdown', label: 'Reference', default: 0, choices: [{ id: 0, label: 'Source' }, { id: 1, label: 'Free Run' }, { id: 2, label: 'SDI IN' }, { id: 3, label: 'HDMI IN' }] }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/scaler-reference', { reference: Number(event.options.reference) }),
      },
      set_tpg_enabled: {
        name: 'Set HX test pattern generator', options: [{ id: 'enabled', type: 'checkbox', label: 'Enabled', default: true }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/tpg-enabled', { enabled: Number(Boolean(event.options.enabled)) }),
      },
      set_hdmi_output_type: enumAction('Set HX HDMI output type', '/api/hx/hdmi-output-type', 'code', HDMI_TYPE_CHOICES),
      set_3g_sdi_level: enumAction('Set HX 3G-SDI output level', '/api/hx/output-3g-b', 'level', ['A', 'B']),
      set_output_1_loop: checkboxAction('Set HX Output 1 loop', '/api/hx/output-1-loop'),
      set_1080i_as_psf: checkboxAction('Set HX 1080i as PSF', '/api/hx/1080i-as-psf'),
      set_auto_save: checkboxAction('Set HX Auto Save', '/api/hx/auto-save'),
      set_umd_enabled: checkboxAction('Set HX UMD overlay', '/api/hx/umd-enabled'),
      set_umd_text: {
        name: 'Set HX UMD text (16 printable ASCII characters)',
        options: [{ id: 'text', type: 'textinput', label: 'Text (up to 16 characters)', default: String(configuration.umd_text ?? 'DECIMATOR DESIGN').trimEnd() }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/umd-text', { text: String(event.options.text ?? '') }),
      },
      toggle_scaler_flip: {
        name: 'Toggle HX scaler image flip',
        options: [{ id: 'axis', type: 'dropdown', label: 'Axis', default: 'horizontal',
          choices: [{ id: 'horizontal', label: 'Horizontal' }, { id: 'vertical', label: 'Vertical' }] }],
        callback: async (event: { options: ActionOptions }) => {
          const axis = event.options.axis
          if (axis !== 'horizontal' && axis !== 'vertical') throw new Error('Choose a flip axis')
          const device = this.selectedDevice()
          const current = device?.configuration?.[`${axis}_flip`]
          if (!this.serviceReachable || !device?.online || device.model !== 'MD-HX' || typeof current !== 'boolean') {
            throw new Error('Current HX flip state unavailable')
          }
          await this.post(`/api/hx/${axis}-flip`, { enabled: Number(!current) })
        },
      },
      set_horizontal_flip: checkboxAction('Set HX horizontal flip', '/api/hx/horizontal-flip'),
      set_vertical_flip: checkboxAction('Set HX vertical flip', '/api/hx/vertical-flip'),
      set_motion_detect_level: {
        name: 'Set HX motion detect level', options: [{ id: 'level', type: 'number', label: 'Level', default: 32, min: 0, max: 1023, step: 1 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/motion-detect-level', { level: Number(event.options.level) }),
      },
      set_lcd_off_time: enumAction('Set HX LCD off time', '/api/hx/lcd-off-time', 'code', LCD_OFF_TIME_CHOICES),
      set_return_to_status_time: enumAction('Set HX Back to Status time', '/api/hx/return-to-status-time', 'code', RETURN_TO_STATUS_TIME_CHOICES),
      set_sd_in_aspect: enumAction('Set HX SD IN ASPECT', '/api/hx/aspect-sd-in', 'code', SD_IN_ASPECT_CHOICES),
      set_sd_out_aspect: enumAction('Set HX SD OUT ASPECT', '/api/hx/aspect-sd-out', 'code', SD_OUT_ASPECT_CHOICES),
      set_in_image_aspect: enumAction('Set HX IN IMAGE ASPECT', '/api/hx/aspect-image-in', 'code', IN_IMAGE_ASPECT_CHOICES),
      set_out_image_aspect: enumAction('Set HX OUT IMAGE ASPECT', '/api/hx/aspect-image-out', 'code',
        OUT_IMAGE_ASPECT_CHOICES.map((label, code) => code === 0 ? 'Fit (Letter/Pillar Box or Anamorphic)' : label)),
      set_safe_action_graticule: checkboxAction('Set HX Safe Action graticule', '/api/hx/graticules/safe-action'),
      set_graticule_16_9_lb_on_4_3: {
        name: 'Set HX graticule aspect: 16:9 LB on 4:3', options: [],
        callback: async () => this.post('/api/hx/graticules/16-9-lb-on-4-3', {}),
      },
      set_graticule_4_3_pb_on_16_9: {
        name: 'Set HX graticule aspect: 4:3 PB on 16:9', options: [],
        callback: async () => this.post('/api/hx/graticules/4-3-pb-on-16-9', {}),
      },
      set_graticule_anamorphic: {
        name: 'Set HX graticule aspect: Anamorphic', options: [],
        callback: async () => this.post('/api/hx/graticules/anamorphic', {}),
      },
      set_safe_title_graticule: checkboxAction('Set HX Safe Title graticule', '/api/hx/graticules/safe-title'),
      set_centre_cross_graticule: checkboxAction('Set HX Centre Cross graticule', '/api/hx/graticules/centre-cross'),
      set_safe_action_graticule_color: enumAction('Set HX Safe Action graticule colour', '/api/hx/graticules/safe-action-color', 'code', GRATICULE_COLOR_CHOICES),
      set_safe_title_graticule_color: enumAction('Set HX Safe Title graticule colour', '/api/hx/graticules/safe-title-color', 'code', GRATICULE_COLOR_CHOICES),
      set_centre_cross_graticule_color: enumAction('Set HX Centre Cross graticule colour', '/api/hx/graticules/centre-cross-color', 'code', GRATICULE_COLOR_CHOICES),
      set_outside_safe_action_graticule_color: enumAction('Set HX Outside Safe Action graticule colour', '/api/hx/graticules/outside-safe-action-color', 'code', GRATICULE_COLOR_CHOICES),
      set_safe_action_vertical_start: {
        name: 'Set HX Safe Action vertical start', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 5, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/sa-vert-start', { value: Number(event.options.value) }),
      },
      set_safe_action_horizontal_start: {
        name: 'Set HX Safe Action horizontal start', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 5, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/sa-horz-start', { value: Number(event.options.value) }),
      },
      set_safe_action_horizontal_end: {
        name: 'Set HX Safe Action horizontal end', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 95, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/sa-horz-end', { value: Number(event.options.value) }),
      },
      set_safe_action_vertical_end: {
        name: 'Set HX Safe Action vertical end', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 95, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/sa-vert-end', { value: Number(event.options.value) }),
      },
      set_safe_title_horizontal_start: {
        name: 'Set HX Safe Title horizontal start', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 10, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/st-horz-start', { value: Number(event.options.value) }),
      },
      set_safe_title_horizontal_end: {
        name: 'Set HX Safe Title horizontal end', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 90, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/st-horz-end', { value: Number(event.options.value) }),
      },
      set_safe_title_vertical_start: {
        name: 'Set HX Safe Title vertical start', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 10, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/st-vert-start', { value: Number(event.options.value) }),
      },
      set_safe_title_vertical_end: {
        name: 'Set HX Safe Title vertical end', options: [{ id: 'value', type: 'number', label: 'Position (%)', default: 90, min: 0, max: 100, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/graticules/st-vert-end', { value: Number(event.options.value) }),
      },
    })
    if (selectedModel === 'MD-HX' && formatChoices.length > 0) Object.assign(actions, {
      set_scaler_output_format: {
        name: 'Set HX scaler output format', options: [{ id: 'code', type: 'dropdown', label: 'Format', default: formatChoices[0].id, choices: formatChoices }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/scaler-output-format', { code: Number(event.options.code) }),
      },
    })
    if (selectedModel === 'MD-HX' && tpgChoices.length > 0) Object.assign(actions, {
      set_tpg_pattern: {
        name: 'Set HX test pattern', options: [{ id: 'code', type: 'dropdown', label: 'Pattern', default: 0, choices: tpgChoices }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/tpg-pattern', { code: Number(event.options.code) }),
      },
    })
    if (selectedModel === 'MD-HX' && audioChoices.length > 0) Object.assign(actions, {
      set_test_audio: {
        name: 'Set HX test audio', options: [
          { id: 'output', type: 'dropdown', label: 'Output', default: 'hdmi', choices: [{ id: 'hdmi', label: 'HDMI' }, { id: 'sdi', label: 'SDI' }] },
          { id: 'code', type: 'dropdown', label: 'Tone', default: 0, choices: audioChoices },
        ],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/test-audio', { output: String(event.options.output), code: Number(event.options.code) }),
      },
    })
    if (selectedModel === 'MD-HX' && audioPairChoices.length > 0) {
      for (const [output, count, label] of [['hdmi', 4, 'HDMI'], ['sdi', 8, 'SDI']] as const) {
        for (let pair = 1; pair <= count; pair++) {
          actions[`set_${output}_audio_pair_${pair}`] = {
            name: `Set HX ${label} output audio pair ${pair}`,
            options: [{ id: 'code', type: 'dropdown', label: 'Source', default: 0, choices: audioPairChoices }],
            callback: async (event: { options: ActionOptions }) => this.post('/api/hx/audio-pair', {
              output, pair, code: Number(event.options.code),
            }),
          }
        }
      }
    }
    if (selectedModel === 'MD-HX') {
      const addCodeAction = (id: string, name: string, path: string, payloadKey: string, labels: unknown[], values?: number[]) => {
        if (labels.length === 0) return
        actions[id] = enumAction(name, path, payloadKey, labels, values)
      }
      addCodeAction('set_horizontal_filter', 'Set HX horizontal filter', '/api/hx/horizontal-filter', 'code',
        Array.isArray(configuration.horizontal_filter_options) ? configuration.horizontal_filter_options : [])
      addCodeAction('set_overlay_target', 'Set HX overlay destination', '/api/hx/overlay-target', 'target',
        OVERLAY_TARGET_CHOICES.map((choice) => choice.label))
      addCodeAction('set_umd_foreground', 'Set HX UMD foreground colour', '/api/hx/umd-foreground', 'code',
        Array.isArray(configuration.umd_foreground_options) ? configuration.umd_foreground_options : [])
      const umdBackgroundOptions = Array.isArray(configuration.umd_background_options) ? configuration.umd_background_options : []
      addCodeAction('set_umd_background', 'Set HX UMD background colour', '/api/hx/umd-background', 'code',
        backgroundMenuCodesAvailable ? umdBackgroundOptions : umdBackgroundOptions.slice(0, LEGACY_BACKGROUND_CODES.length),
        backgroundMenuCodesAvailable ? undefined : LEGACY_BACKGROUND_CODES)
      addCodeAction('set_input_format_overlay', 'Set HX input-format status banner', '/api/hx/input-format-overlay', 'code',
        Array.isArray(configuration.input_format_overlay_options) ? configuration.input_format_overlay_options : [])
      addCodeAction('set_input_format_foreground', 'Set HX input-format foreground colour', '/api/hx/input-format-foreground', 'code',
        Array.isArray(configuration.input_format_foreground_options) ? configuration.input_format_foreground_options : [])
      const inputBackgroundOptions = Array.isArray(configuration.input_format_background_options) ? configuration.input_format_background_options : []
      addCodeAction('set_input_format_background', 'Set HX input-format background colour', '/api/hx/input-format-background', 'code',
        backgroundMenuCodesAvailable ? inputBackgroundOptions : inputBackgroundOptions.slice(0, LEGACY_BACKGROUND_CODES.length),
        backgroundMenuCodesAvailable ? undefined : LEGACY_BACKGROUND_CODES)
      addCodeAction('set_no_signal_foreground', 'Set HX No Signal foreground colour', '/api/hx/no-signal-foreground', 'code',
        noSignalColorChoices.map((choice) => choice.label))
      addCodeAction('set_no_signal_background', 'Set HX No Signal background colour', '/api/hx/no-signal-background', 'code',
        noSignalColorChoices.map((choice) => choice.label))

      actions.set_audio_meter_group = {
        name: 'Set HX audio meter group', options: [
          { id: 'group', type: 'dropdown', label: 'Group', default: 1, choices: [1, 2, 3, 4].map((n) => ({ id: n, label: `Group ${n}` })) },
          { id: 'enabled', type: 'checkbox', label: 'Enabled', default: true },
        ],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/audio-meters', {
          field: `group_${Number(event.options.group)}`, value: Number(Boolean(event.options.enabled)),
        }),
      }
      actions.set_audio_meter_scale = {
        name: 'Set HX audio meter scale', options: [{ id: 'enabled', type: 'checkbox', label: 'Show scale', default: true }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/audio-meters', {
          field: 'scale', value: Number(Boolean(event.options.enabled)),
        }),
      }
      const addMeterEnum = (id: string, name: string, field: string, labels: unknown[], values?: number[]) => {
        if (labels.length === 0) return
        actions[id] = {
          name, options: [{ id: 'value', type: 'dropdown', label: name, default: values?.[0] ?? 0, choices: choicesFromLabels(labels, values) }],
          callback: async (event: { options: ActionOptions }) => this.post('/api/hx/audio-meters', {
            field, value: Number(event.options.value),
          }),
        }
      }
      addMeterEnum('set_audio_meter_style', 'Set HX audio meter style', 'style',
        Array.isArray(meterConfig.style_options) ? meterConfig.style_options : [])
      addMeterEnum('set_audio_meter_combination', 'Set HX audio meter combination', 'combination',
        Array.isArray(meterConfig.combination_options) ? meterConfig.combination_options : [])
      addMeterEnum('set_audio_meter_transparency', 'Set HX audio meter transparency', 'transparency',
        ['0%', '25%', '50%'], [3, 2, 1])
      addMeterEnum('set_audio_meter_bar_scale', 'Set HX audio meter bar scale', 'bar_scale',
        Array.isArray(meterConfig.bar_scale_options) ? meterConfig.bar_scale_options : [])
      addMeterEnum('set_audio_meter_bar_ballistics', 'Set HX audio meter bar ballistics', 'bar_ballistics',
        Array.isArray(meterConfig.ballistics_options) ? meterConfig.ballistics_options : [])
      addMeterEnum('set_audio_meter_float_ballistics', 'Set HX audio meter float ballistics', 'float_ballistics',
        Array.isArray(meterConfig.ballistics_options) ? meterConfig.ballistics_options : [])
      addMeterEnum('set_audio_meter_reference_level', 'Set HX audio meter reference level', 'reference_level',
        Array.isArray(meterConfig.reference_level_options) ? meterConfig.reference_level_options : [])
      for (const [field, label] of [['yellow_start_dbfs', 'Yellow start (dBFS)'], ['green_start_dbfs', 'Green start (dBFS)']] as const) {
        actions[`set_audio_meter_${field}`] = {
          name: `Set HX audio meter ${label}`, options: [{ id: 'value', type: 'number', label, default: field === 'yellow_start_dbfs' ? -10 : -20, min: -100, max: 0, step: 0.5 }],
          callback: async (event: { options: ActionOptions }) => this.post('/api/hx/audio-meters', {
            field, value: Number(event.options.value),
          }),
        }
      }
      actions.set_audio_meter_bar_thickness = {
        name: 'Set HX audio meter bar thickness', options: [{ id: 'value', type: 'dropdown', label: 'Pixels', default: 6, choices: Array.from({ length: 12 }, (_, i) => ({ id: 2 * (i + 1), label: String(2 * (i + 1)) })) }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/audio-meters', { field: 'bar_thickness', value: Number(event.options.value) }),
      }
      actions.set_audio_meter_margin = {
        name: 'Set HX audio meter margin', options: [{ id: 'value', type: 'number', label: 'Margin (%)', default: 5, min: 0, max: 25, step: 0.5 }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/hx/audio-meters', { field: 'margin_percent', value: Number(event.options.value) }),
      }
    }
    if (selectedModel === 'MD-LX') Object.assign(actions, {
      set_lx_output_mode: {
        name: 'Set LX output mode', options: [{ id: 'mode', type: 'dropdown', label: 'Mode', default: 0, choices: [
          { id: 0, label: 'Auto Select' }, { id: 1, label: 'SDI to HDMI / HDMI to SDI' },
          { id: 2, label: 'SDI to HDMI and SDI' }, { id: 3, label: 'HDMI to HDMI and SDI' },
        ] }],
        callback: async (event: { options: ActionOptions }) => this.post('/api/lx/output-mode', { mode: Number(event.options.mode) }),
      },
    })
    this.setActionDefinitions(actions as never)
    const { sections, presets } = buildPresets(selectedModel)
    this.setPresetDefinitions(sections, presets)
  }

  private updateFeedbacks(selectedModel = '', modelControls: Record<string, unknown>[] = []): void {
    const inputFeedback = (locked: boolean) => ({
      name: locked ? 'Selected input locked' : 'Selected input unlocked',
      type: 'boolean', defaultStyle: { color: 0xffffff, bgcolor: locked ? 0x008000 : 0x884300 },
      options: [{ id: 'input', type: 'dropdown', label: 'Input', default: selectedModel === 'DMON-QUAD' ? 'input_1' : 'hdmi', choices: selectedModel === 'DMON-QUAD'
        ? [1, 2, 3, 4].map((channel) => ({ id: `input_${channel}`, label: `SDI Input ${channel}` }))
        : [
          { id: 'hdmi', label: 'HDMI (HX/LX)' }, { id: 'sdi', label: 'SDI (HX/LX)' },
          { id: 'input_1', label: 'SDI (12G-CROSS)' }, { id: 'input_2', label: 'HDMI (12G-CROSS)' },
          { id: 'input_3', label: 'Genlock (12G-CROSS)' },
        ] }],
      callback: (event: { options: ActionOptions }) => {
        const device = this.selectedDevice()
        const key = String(event.options.input)
        const input = key.startsWith('input_')
          ? device?.input_channels?.find((channel) => channel.number === Number(key.slice(-1)))
          : device?.inputs?.[key as 'hdmi' | 'sdi']
        const expectedLock = locked && event.options.state !== 'unlocked'
        return this.serviceReachable && Boolean(device?.online && input?.locked === expectedLock)
      },
    })
    const feedbacks: Record<string, unknown> = {
      configuration_matches: {
        name: 'Selected route or effect is active', type: 'boolean',
        defaultStyle: { color: 0xffffff, bgcolor: 0x10704d },
        options: [{ id: 'state', type: 'dropdown', label: 'Setting',
          default: selectedModel === 'MD-HX' ? 'hx_scaler'
            : selectedModel === 'MD-LX' ? 'lx_sdi'
              : selectedModel === '12G-CROSS' ? 'cross_scaler_output' : 'dmon_multiview',
          choices: Object.entries(buttonStates)
            .filter(([, state]) => state.model === selectedModel)
            .map(([id, state]) => ({ id, label: state.label })) }],
        callback: (event: { options: ActionOptions }) => {
          const state = buttonStates[String(event.options.state) as keyof typeof buttonStates]
          const device = this.selectedDevice()
          return Boolean(this.serviceReachable && device?.online && state && device.model === state.model
            && device.configuration?.[state.field] === state.value)
        },
      },
      device_online: {
        name: 'Selected device online', type: 'boolean', defaultStyle: { color: 0xffffff, bgcolor: 0x008000 }, options: [],
        callback: () => this.serviceReachable && Boolean(this.selectedDevice()?.online),
      },
      input_locked: inputFeedback(true),
      input_unlocked: inputFeedback(false),
      service_error: {
        name: 'Service polling failed', type: 'boolean', defaultStyle: { color: 0xffffff, bgcolor: 0x800000 }, options: [],
        callback: () => !this.serviceReachable,
      },
      discovery_error: {
        name: 'USB discovery failed', type: 'boolean', defaultStyle: { color: 0xffffff, bgcolor: 0x800000 }, options: [],
        callback: () => Boolean(this.snapshot.discovery_error),
      },
      device_error: {
        name: 'Selected device read failed', type: 'boolean', defaultStyle: { color: 0xffffff, bgcolor: 0x800000 }, options: [],
        callback: () => Boolean(this.selectedDevice()?.error),
      },
    }
    if (selectedModel === '12G-CROSS' || selectedModel === 'DMON-QUAD') {
      const controls = modelControls.filter((control) => String(control.field ?? '') !== '')
      const choices = controls.map((control) => ({
        id: String(control.field),
        label: String(control.label ?? control.field),
      }))
      const first = controls[0]
      feedbacks.model_control_matches = {
        name: 'Selected model control matches value',
        type: 'boolean',
        defaultStyle: { color: 0xffffff, bgcolor: 0x10704d },
        options: [
          { id: 'field', type: 'dropdown', label: 'Control', default: choices[0]?.id ?? '', choices },
          { id: 'value', type: 'textinput', label: 'Expected value or menu label', default: String(first?.value ?? '') },
        ],
        callback: (event: { options: ActionOptions }) => {
          const device = this.selectedDevice()
          const field = String(event.options.field ?? '')
          const expected = String(event.options.value ?? '')
          const availableControls = device?.configuration?.controls
          const deviceControls = Array.isArray(availableControls) ? availableControls : []
          const control = deviceControls.find((item) => String(asRecord(item).field ?? '') === field)
          const selectedControl = asRecord(control)
          const observed = selectedControl.value
          const matchesRaw = String(observed ?? '') === expected
          const options = Array.isArray(selectedControl.options) ? selectedControl.options : []
          const selectedOption = options.find((item) => String(asRecord(item).value ?? '') === String(observed ?? ''))
          const matchesSelectLabel = selectedControl.type === 'select'
            && selectedOption !== undefined
            && String(asRecord(selectedOption).label ?? '') === expected
          const observedToggle = observed === true || observed === 1 || observed === '1' || observed === 'true'
          const matchesToggleLabel = selectedControl.type === 'toggle'
            && (observedToggle ? expected === 'On' : ['0', 'false'].includes(String(observed)) && expected === 'Off')
          const stateOptions = Array.isArray(selectedControl.state_options) ? selectedControl.state_options : []
          const selectedState = stateOptions.find((item) => String(asRecord(item).value ?? '') === String(observed ?? ''))
          const matchesStateLabel = selectedControl.type === 'group_toggle'
            && selectedState !== undefined
            && String(asRecord(selectedState).label ?? '') === expected
          return Boolean(this.serviceReachable && device?.online && device.model === selectedModel
            && control && (matchesRaw || matchesSelectLabel || matchesToggleLabel || matchesStateLabel))
        },
      }
    }
    const fixture = fixtureControls(this.selectedDevice()?.configuration)
    if (fixture.length) {
      for (const control of fixture) {
        const expectedOption = control.type === 'select' && control.options.length
          ? { id: 'value', type: 'dropdown', label: 'Expected value', default: control.value ?? control.options[0].value,
              choices: control.options.map((item) => ({ id: item.value, label: item.label })) }
          : { id: 'value', type: 'textinput', label: 'Expected value', default: String(control.value ?? '') }
        feedbacks[fixtureId(control.field) + '_matches'] = {
          name: `UCP fixture · ${control.label} matches`, type: 'boolean',
          defaultStyle: { color: 0xffffff, bgcolor: 0x10704d },
          options: [expectedOption],
          callback: (event: { options: ActionOptions }) => Boolean(this.serviceReachable
            && this.selectedDevice()?.online && fixtureControls(this.selectedDevice()?.configuration)
              .some((item) => item.field === control.field && item.value !== null
                && item.value === String(event.options.value))),
        }
      }
      feedbacks.ucp_fixture_matches = {
        name: 'UCP fixture control matches value', type: 'boolean',
        defaultStyle: { color: 0xffffff, bgcolor: 0x10704d },
        options: [
          { id: 'field', type: 'dropdown', label: 'Control', default: fixture[0].field,
            choices: fixture.map((item) => ({ id: item.field, label: item.label })) },
          { id: 'value', type: 'textinput', label: 'Expected value', default: String(fixture[0].value ?? '') },
        ],
        callback: (event: { options: ActionOptions }) => Boolean(this.serviceReachable
          && this.selectedDevice()?.online && fixtureControls(this.selectedDevice()?.configuration)
            .some((item) => item.field === String(event.options.field) && item.value !== null
              && item.value === String(event.options.value))),
      }
    }
    const live = liveControls(this.selectedDevice()?.configuration)
    const liveMatch = (field: string, value: string) => Boolean(this.serviceReachable && this.selectedDevice()?.online
      && liveControls(this.selectedDevice()?.configuration).some((item) => item.field === field && item.value !== null && item.value === value))
    for (const control of live) {
      const expectedOption = control.type === 'select' && control.options.length
        ? { id: 'value', type: 'dropdown', label: 'Expected value', default: control.value ?? control.options[0].value,
            choices: control.options.map((item) => ({ id: item.value, label: item.label })) }
        : { id: 'value', type: 'textinput', label: 'Expected value', default: String(control.value ?? '') }
      feedbacks[liveId(control.field) + '_matches'] = {
        name: `LIVE hardware beta readback · ${control.label} matches`, type: 'boolean',
        defaultStyle: { color: 0xffffff, bgcolor: 0x10704d }, options: [expectedOption],
        callback: (event: { options: ActionOptions }) => liveMatch(control.field, String(event.options.value ?? '')),
      }
    }
    if (live.length) feedbacks.ucp_live_matches = {
      name: 'LIVE hardware beta control readback matches value', type: 'boolean',
      defaultStyle: { color: 0xffffff, bgcolor: 0x10704d },
      options: [
        { id: 'field', type: 'dropdown', label: 'Control', default: live[0].field,
          choices: live.map((item) => ({ id: item.field, label: item.label })) },
        { id: 'value', type: 'textinput', label: 'Expected value', default: String(live[0].value ?? '') },
      ],
      callback: (event: { options: ActionOptions }) => liveMatch(String(event.options.field ?? ''), String(event.options.value ?? '')),
    }
    this.setFeedbackDefinitions(feedbacks as never)
  }

  private updateVariableDefinitions(model = ''): void {
    const definitions: Record<string, { name: string }> = {
      model: { name: 'Selected device model' }, serial: { name: 'Selected device serial' },
      custom_name: { name: 'Selected device custom name' },
      firmware: { name: 'Firmware version' }, online: { name: 'Device online (yes/no)' },
      register_version: { name: 'Register header version' }, observed_at: { name: 'Device observation time' },
      last_seen_at: { name: 'Device last seen time' },
      sdi_locked: { name: 'SDI input locked (yes/no)' }, sdi_format: { name: 'SDI input format' },
      hdmi_locked: { name: 'HDMI input locked (yes/no)' }, hdmi_format: { name: 'HDMI input format' },
      input_1_locked: { name: '12G-CROSS SDI input locked (yes/no)' }, input_1_format: { name: '12G-CROSS SDI input format' },
      input_2_locked: { name: '12G-CROSS HDMI input locked (yes/no)' }, input_2_format: { name: '12G-CROSS HDMI input format' },
      input_3_locked: { name: '12G-CROSS Genlock input locked (yes/no)' }, input_3_format: { name: '12G-CROSS Genlock input format' },
      genlock_locked: { name: '12G-CROSS genlock locked (yes/no)' }, genlock_format: { name: '12G-CROSS genlock format' },
      sdi_output_source: { name: 'HX SDI output source' }, hdmi_output_source: { name: 'HX HDMI output source' },
      scaler_source: { name: 'HX scaler input source' }, scaler_reference: { name: 'HX scaler reference' },
      scaler_output_format: { name: 'HX scaler output format' }, lx_output_mode: { name: 'LX output mode' },
      scaler_routed: { name: 'HX scaler routed to an output (yes/no)' },
      hdmi_output_type: { name: 'HX HDMI output type' }, overlay_target: { name: 'HX overlay destination' },
      output_3g_sdi_level: { name: 'HX 3G-SDI level (A/B)' }, output_1_loop: { name: 'HX Output 1 loop (yes/no)' },
      input_1080i_as_psf: { name: 'HX 1080i interpreted as PSF (yes/no)' }, horizontal_filter: { name: 'HX horizontal filter' },
      motion_detect_level: { name: 'HX motion detect level' }, horizontal_flip: { name: 'HX horizontal flip (yes/no)' },
      vertical_flip: { name: 'HX vertical flip (yes/no)' }, auto_save: { name: 'HX Auto Save (yes/no)' },
      lcd_off_time: { name: 'HX LCD off time' },
      return_to_status_time: { name: 'HX Back to Status time' },
      sd_in_aspect: { name: 'HX SD IN ASPECT' },
      sd_out_aspect: { name: 'HX SD OUT ASPECT' },
      in_image_aspect: { name: 'HX IN IMAGE ASPECT' },
      out_image_aspect: { name: 'HX OUT IMAGE ASPECT' },
      safe_action_graticule: { name: 'HX Safe Action graticule (yes/no)' },
      safe_title_graticule: { name: 'HX Safe Title graticule (yes/no)' },
      centre_cross_graticule: { name: 'HX Centre Cross graticule (yes/no)' },
      safe_action_graticule_color: { name: 'HX Safe Action graticule colour' },
      safe_title_graticule_color: { name: 'HX Safe Title graticule colour' },
      centre_cross_graticule_color: { name: 'HX Centre Cross graticule colour' },
      outside_safe_action_graticule_color: { name: 'HX Outside Safe Action graticule colour' },
      safe_action_vertical_start_percent: { name: 'HX Safe Action vertical start (%)' },
      safe_action_horizontal_start_percent: { name: 'HX Safe Action horizontal start (%)' },
      safe_action_horizontal_end_percent: { name: 'HX Safe Action horizontal end (%)' },
      safe_action_vertical_end_percent: { name: 'HX Safe Action vertical end (%)' },
      safe_title_horizontal_start_percent: { name: 'HX Safe Title horizontal start (%)' },
      safe_title_horizontal_end_percent: { name: 'HX Safe Title horizontal end (%)' },
      safe_title_vertical_start_percent: { name: 'HX Safe Title vertical start (%)' },
      safe_title_vertical_end_percent: { name: 'HX Safe Title vertical end (%)' },
      tpg_enabled: { name: 'HX test pattern generator (yes/no)' }, tpg_pattern: { name: 'HX test pattern' },
      tpg_pattern_code: { name: 'HX test pattern raw code' },
      hdmi_test_audio: { name: 'HX HDMI test audio' }, sdi_test_audio: { name: 'HX SDI test audio' },
      umd_enabled: { name: 'HX UMD overlay enabled (yes/no)' }, umd_text: { name: 'HX UMD text (up to 16 characters)' },
      umd_text_bytes_hex: { name: 'HX UMD text raw bytes 0xc0–0xcf (hex)' },
      umd_text_escaped: { name: 'HX UMD text with non-printable bytes escaped' },
      umd_foreground: { name: 'HX UMD foreground colour' },
      umd_background: { name: 'HX UMD background colour' }, input_format_overlay: { name: 'HX input-format banner mode' },
      input_format_foreground: { name: 'HX input-format foreground colour' }, input_format_background: { name: 'HX input-format background colour' },
      no_signal_foreground: { name: 'HX No Signal foreground colour' }, no_signal_background: { name: 'HX No Signal background colour' },
      umd_foreground_code: { name: 'HX UMD foreground raw code' }, umd_background_code: { name: 'HX UMD background raw register code' },
      umd_background_option_code: { name: 'HX UMD background menu choice code' },
      input_format_overlay_code: { name: 'HX input-format banner raw code' },
      input_format_foreground_code: { name: 'HX input-format foreground raw code' },
      input_format_background_code: { name: 'HX input-format background raw register code' },
      input_format_background_option_code: { name: 'HX input-format background menu choice code' },
      aspect_sdi_to_sdi_code: { name: 'HX SDI to SDI aspect raw code' },
      aspect_sdi_to_hdmi_code: { name: 'HX SDI to HDMI aspect raw code' },
      aspect_hdmi_to_sdi_code: { name: 'HX HDMI to SDI aspect raw code' },
      aspect_hdmi_to_hdmi_code: { name: 'HX HDMI to HDMI aspect raw code' },
      hdmi_audio_pairs: { name: 'HX HDMI embedded audio pair assignments' },
      sdi_audio_pairs: { name: 'HX SDI embedded audio pair assignments' },
      audio_meter_groups: { name: 'HX audio meter groups enabled (comma-separated)' }, audio_meter_scale: { name: 'HX audio meter scale (yes/no)' },
      audio_meter_style: { name: 'HX audio meter style' }, audio_meter_combination: { name: 'HX audio meter combination' },
      audio_meter_transparency: { name: 'HX audio meter transparency' }, audio_meter_bar_scale: { name: 'HX audio meter bar scale' },
      audio_meter_bar_ballistics: { name: 'HX audio meter bar ballistics' }, audio_meter_float_ballistics: { name: 'HX audio meter float ballistics' },
      audio_meter_reference_level: { name: 'HX audio meter reference level' }, audio_meter_yellow_start_dbfs: { name: 'HX audio meter yellow threshold (dBFS)' },
      audio_meter_green_start_dbfs: { name: 'HX audio meter green threshold (dBFS)' }, audio_meter_bar_thickness: { name: 'HX audio meter bar thickness' },
      audio_meter_margin_percent: { name: 'HX audio meter margin (%)' },
      sampled_at: { name: 'Status sample time' },
      device_state_json: { name: 'Selected device read-only state (JSON)' },
      cross_sdi_output_source: { name: '12G-CROSS SDI output source (register value)' },
      cross_hdmi_output_source: { name: '12G-CROSS HDMI output source (register value)' },
      cross_scaler_output_format: { name: '12G-CROSS scaler output format (register value)' },
      cross_scaler_reference: { name: '12G-CROSS scaler reference (register value)' },
      cross_genlock: { name: '12G-CROSS genlock setting (register value)' },
      cross_audio_pairs: { name: '12G-CROSS audio pair mapping (JSON)' },
      dmon_output_select: { name: 'DMON-QUAD output select (register value)' },
      dmon_multi_viewer_enabled: { name: 'DMON-QUAD multiview output enabled (register value)' },
      dmon_output_format: { name: 'DMON-QUAD multiview output format (register value)' },
      dmon_layout: { name: 'DMON-QUAD layout (register value)' },
      dmon_window_count: { name: 'DMON-QUAD window count' },
      dmon_audio_source: { name: 'DMON-QUAD audio source (register value)' },
      dmon_window_sources: { name: 'DMON-QUAD window sources (JSON)' },
      dmon_umd_enabled: { name: 'DMON-QUAD UMD enables (JSON)' },
      dmon_umd_text: { name: 'DMON-QUAD UMD text by window (JSON)' },
      service_error: { name: 'Service polling error' },
      discovery_error: { name: 'USB discovery error' },
      device_error: { name: 'Selected device read error' },
      service_control_write_status: { name: 'Service write journal status for selected serial (clear/pending/unknown)' },
      service_control_write_field: { name: 'Service write journal field for selected serial' },
      service_control_write_started_at: { name: 'Service write journal start time for selected serial' },
      service_control_write_error: { name: 'Service write journal error detail for selected serial' },
      model_control_status: { name: 'Last model control status (queued/running/pending/unknown/succeeded/failed)' },
      model_control_field: { name: 'Last model control field' },
      model_control_requested_value: { name: 'Last model control requested value' },
      model_control_started_at: { name: 'Last model control request start time' },
      model_control_http_status: { name: 'Last model control HTTP status or no_response' },
      model_control_service_outcome: { name: 'Last model control service outcome' },
      model_control_service_detail: { name: 'Last model control service response detail' },
      model_control_response_at: { name: 'Last model control response time' },
      model_control_error: { name: 'Last model control error' },
      beta_report_json: { name: 'Local hardware beta report JSON (review before sharing)' },
      beta_report_error: { name: 'Hardware beta report validation error' },
      profile_apply_result: { name: 'Last profile application result' },
      profile_apply_error: { name: 'Last profile application error' },
      profile_export_json: { name: 'Last exported configuration profile (JSON)' },
      profile_export_result: { name: 'Last profile export result' },
      profile_export_error: { name: 'Last profile export error' },
      observed_defaults_profile_json: { name: 'Observed defaults profile (JSON)' },
      observed_defaults_profile_result: { name: 'Last observed defaults profile load result' },
      observed_defaults_profile_error: { name: 'Last observed defaults profile load error' },
    }
    if (model !== 'MD-HX') {
      for (const key of HX_ONLY_VARIABLE_KEYS) delete definitions[key]
    }
    if (model !== '12G-CROSS') {
      for (const key of ['input_1_locked', 'input_1_format', 'input_2_locked', 'input_2_format', 'input_3_locked',
        'input_3_format', 'genlock_locked', 'genlock_format', 'cross_sdi_output_source', 'cross_hdmi_output_source', 'cross_scaler_output_format',
        'cross_scaler_reference', 'cross_genlock', 'cross_audio_pairs']) delete definitions[key]
    }
    if (model !== 'DMON-QUAD') {
      for (const key of ['dmon_output_select', 'dmon_multi_viewer_enabled', 'dmon_output_format', 'dmon_layout',
        'dmon_window_count', 'dmon_audio_source', 'dmon_window_sources', 'dmon_umd_enabled', 'dmon_umd_text']) {
        delete definitions[key]
      }
    }
    if (model === 'DMON-QUAD' || model === '12G-CROSS') {
      const controls = this.selectedDevice()?.configuration?.controls
      const prefix = model === '12G-CROSS' ? 'cross' : 'dmon'
      for (const item of Array.isArray(controls) ? controls : []) {
        const control = asRecord(item)
        const field = String(control.field ?? '')
        if (!field) continue
        definitions[`${prefix}_control_${field.toLowerCase()}`] = {
          name: `${model} ${String(control.label ?? field)} control value`,
        }
        if (control.type === 'select' || control.type === 'toggle' || control.type === 'group_toggle') {
          definitions[`${prefix}_control_${field.toLowerCase()}_label`] = {
            name: `${model} ${String(control.label ?? field)} control label`,
          }
        }
      }
    }
    for (const control of fixtureControls(this.selectedDevice()?.configuration)) {
      definitions[fixtureId(control.field)] = { name: `UCP fixture ${control.label}` }
    }
    for (const control of liveControls(this.selectedDevice()?.configuration)) {
      definitions[liveId(control.field)] = { name: `LIVE hardware beta readback ${control.label}` }
    }
    Object.assign(definitions, {
      ucp_live_armed: { name: 'LIVE hardware beta armed (yes/no)' },
      ucp_live_write_status: { name: 'LIVE hardware beta last write status' },
      ucp_live_write_field: { name: 'LIVE hardware beta last write field' },
      ucp_live_write_baseline: { name: 'LIVE hardware beta last write baseline (record for restoration)' },
      ucp_live_write_requested: { name: 'LIVE hardware beta last requested value' },
      ucp_live_write_observed: { name: 'LIVE hardware beta last readback value' },
      ucp_live_write_error: { name: 'LIVE hardware beta last write error (inspect before rearming)' },
      ucp_live_write_restore_status: { name: 'LIVE hardware beta gateway rollback result (not physical validation)' },
    })
    this.setVariableDefinitions(definitions as never)
  }

  private updateVariableDefinitionsIfDeviceModelChanged(): void {
    const model = this.selectedDevice()?.model ?? ''
    const key = JSON.stringify([model, fixtureControls(this.selectedDevice()?.configuration).map((c) => c.field), liveControls(this.selectedDevice()?.configuration).map((c) => c.field)])
    if (key === this.variableModelKey) return
    this.variableModelKey = key
    this.updateVariableDefinitions(model)
  }
}
