// Definitions for the offline UCP fixture protocol. No hardware endpoint is used.
export type FixtureControl = {
  field: string
  label: string
  type: 'select' | 'text'
  value: string | null
  editable: boolean
  options: { value: string; label: string }[]
}

export function fixtureControls(configuration: Record<string, unknown> | undefined): FixtureControl[] {
  if (configuration?.ucp_fixture !== true || !Array.isArray(configuration.ucp_controls)) return []
  return configuration.ucp_controls.filter((item): item is FixtureControl =>
    item !== null && typeof item === 'object' && typeof item.field === 'string'
      && /^[a-z0-9-]+$/.test(item.field) && typeof item.label === 'string'
      && (item.type === 'select' || item.type === 'text') && Array.isArray(item.options))
}

export function fixtureId(field: string): string {
  return 'ucp_' + field.replaceAll('-', '_')
}

// A distinct hardware-beta namespace cannot accidentally dispatch a fixture
// button to live USB (or vice versa). The gateway is the authority on mapping.
export type LiveControl = FixtureControl & { live_testable: boolean }
export function liveControls(config: Record<string, unknown> | undefined): LiveControl[] {
  if (config?.ucp_fixture === true || config?.ucp_live !== true || !Array.isArray(config.ucp_controls)) return []
  const seen = new Set<string>()
  return config.ucp_controls.filter((item): item is LiveControl => {
    if (!item || typeof item !== 'object' || typeof item.field !== 'string'
      || !/^[a-z0-9-]+$/.test(item.field) || typeof item.label !== 'string'
      || !['select', 'text'].includes(item.type)
      || !(item.value === null || typeof item.value === 'string')
      || typeof item.live_testable !== 'boolean'
      || typeof item.editable !== 'boolean'
      || !Array.isArray(item.options)
      || item.options.some((o: unknown) => !o || typeof o !== 'object'
        || typeof (o as { value?: unknown }).value !== 'string'
        || typeof (o as { label?: unknown }).label !== 'string')
      || seen.has(item.field)) return false
    seen.add(item.field)
    return true
  })
}
export function liveId(field: string): string {
  return 'ucp_live_' + field.replaceAll('-', '_')
}
