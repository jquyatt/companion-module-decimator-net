// Local report assembly. Device serials and service addresses are never included.
const PREFIXES = new Set('CLA CLB CLC CPA CPB CPC CPE LXA LXB LXC LXD CLD CLE CLF KPA KPB MQC MQD MDA MDB VFA VFB VLA VLB VPA VPB MPA MPB OAA OBA'.split(' '))

export function buildBetaReport(input: Record<string, unknown>, firmware?: string): Record<string, unknown> {
  const field = (key: string, fallback = '') => String(input[key] ?? fallback).trim()
  const prefix = field('model_prefix').toUpperCase()
  const digest = field('wheel_sha256').toLowerCase()
  const result = field('result', 'not-tested')
  const restore = field('restore', 'not-tested')
  if (!PREFIXES.has(prefix)) throw new Error('Enter a supported model prefix')
  if (!/^[0-9a-f]{64}$/.test(digest)) throw new Error('Enter the candidate wheel SHA-256')
  if (!['pass', 'fail', 'inconclusive', 'not-tested'].includes(result)) throw new Error('Invalid result')
  if (!['exact', 'failed', 'not-tested'].includes(restore)) throw new Error('Invalid restore result')
  const row = {
    control: field('control'), menu_option: field('menu_option'), baseline: field('baseline'),
    requested: field('requested'), expected: field('expected'), observed: field('observed'),
    independent_evidence: field('independent_evidence'), restore, result, reproduction: field('reproduction'),
  }
  if (!row.control) throw new Error('Enter the control label')
  if (['pass', 'fail'].includes(result) && ![row.baseline, row.requested, row.expected, row.observed].every(Boolean))
    throw new Error('Pass and fail require baseline, requested, expected and observed values')
  if (result === 'pass' && (restore !== 'exact' || !row.independent_evidence))
    throw new Error('Pass requires independent evidence and exact restoration')
  return {
    schema: 'decimator-net-hardware-beta/1', candidate_version: field('candidate_version', '0.2.0b78') || 'unknown',
    wheel_sha256: digest, model_prefix: prefix, hardware_revision: field('hardware_revision') || 'unknown',
    firmware: field('firmware') || firmware || 'unknown', ucp_version: field('ucp_version') || 'unknown', results: [row],
  }
}
