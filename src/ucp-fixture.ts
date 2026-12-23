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
