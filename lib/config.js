/** Defaults, live-editable schema, and plain reads for the automatic plugin updater. */
import z from '@deepseek-ai/schemastery'

export const DEFAULTS = Object.freeze({
  checkOnStart: true,
  initialDelaySeconds: 30,
  intervalMinutes: 360,
  includeSelf: true,
  allowPrerelease: false,
  exclude: Object.freeze([]),
  dryRun: false,
})

export const CONFIG_FIELDS = Object.freeze([
  'checkOnStart',
  'initialDelaySeconds',
  'intervalMinutes',
  'includeSelf',
  'allowPrerelease',
  'exclude',
  'dryRun',
])

/** Every field is volatile so the Settings form can edit it without remounting the plugin. */
export const Config = z.object({
  checkOnStart: z.boolean()
    .default(DEFAULTS.checkOnStart)
    .description('Check for updates shortly after the plugin starts. When disabled, the first check waits for intervalMinutes.')
    .volatile(),
  initialDelaySeconds: z.natural()
    .min(0)
    .max(86400)
    .default(DEFAULTS.initialDelaySeconds)
    .description('Seconds to wait before the first check after the plugin starts. 0 checks immediately.')
    .volatile(),
  intervalMinutes: z.natural()
    .min(0)
    .max(10080)
    .default(DEFAULTS.intervalMinutes)
    .description('Minutes between scheduled update checks. 0 disables scheduled checks; the startup check and /plugin-update commands still work.')
    .volatile(),
  includeSelf: z.boolean()
    .default(DEFAULTS.includeSelf)
    .description('Allow this plugin to update itself when it was installed from a registry.')
    .volatile(),
  allowPrerelease: z.boolean()
    .default(DEFAULTS.allowPrerelease)
    .description('Include prerelease versions when choosing a third-party update.')
    .volatile(),
  exclude: z.array(z.string())
    .default([])
    .description('Package names that must never be updated automatically.')
    .volatile(),
  dryRun: z.boolean()
    .default(DEFAULTS.dryRun)
    .description('Check and report without installing updates.')
    .volatile(),
}).description('Automatic plugin updates: how often the profile checks installed plugins, which releases to accept, and which packages to skip.')

function unwrap(value, fallback) {
  const plain = value !== null && typeof value === 'object' && typeof value.get === 'function'
    ? value.get()
    : value
  return plain === undefined || plain === null ? fallback : plain
}

/**
 * Return plain values for a resolved or raw config, including Volatile references.
 * @param {object | undefined} config - resolved Config or a plain test config.
 * @returns {object} the normalized values used by the scheduler and update pass.
 */
export function readConfig(config) {
  const source = config ?? {}
  const exclude = unwrap(source.exclude, DEFAULTS.exclude)
  const excludeList = Array.isArray(exclude)
    ? [...new Set(exclude
        .filter(item => typeof item === 'string')
        .map(item => item.trim())
        .filter(item => item !== ''))]
    : []
  return {
    checkOnStart: unwrap(source.checkOnStart, DEFAULTS.checkOnStart),
    initialDelaySeconds: unwrap(source.initialDelaySeconds, DEFAULTS.initialDelaySeconds),
    intervalMinutes: unwrap(source.intervalMinutes, DEFAULTS.intervalMinutes),
    includeSelf: unwrap(source.includeSelf, DEFAULTS.includeSelf),
    allowPrerelease: unwrap(source.allowPrerelease, DEFAULTS.allowPrerelease),
    exclude: excludeList,
    dryRun: unwrap(source.dryRun, DEFAULTS.dryRun),
  }
}

/**
 * Names in a resolved config that the schema does not declare. Schemastery passes unknown fields through, so the
 * plugin checks them itself and refuses a typo instead of silently ignoring it.
 * @param {object | undefined} config - resolved config.
 * @returns {string[]} unknown field names.
 */
export function unknownConfigFields(config) {
  if (config === null || typeof config !== 'object') return []
  const known = new Set(CONFIG_FIELDS)
  return Object.keys(config).filter(field => !known.has(field))
}
