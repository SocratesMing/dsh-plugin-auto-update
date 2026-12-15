/** Host half of the automatic plugin updater: configurable scheduling and the /plugin-update command. */
import { Config, DEFAULTS, readConfig, unknownConfigFields } from './lib/config.js'
import { formatLastRun, formatReport, runUpdatePass } from './lib/update.js'

export { Config }

/** @type {string} */
export const name = '@suzumu888/dsh-plugin-auto-update'
export const inject = ['pluginManager']

const TIMING_FIELDS = new Set(['checkOnStart', 'initialDelaySeconds', 'intervalMinutes'])

/**
 * Plugin activation may run inside HMR's AsyncLocalStorage transaction, and any async work started there inherits
 * that transaction. Plugin Manager then rejects a later update with "HMR transactions cannot be nested". HMR clears
 * the transaction for its own watchers with `executing.exit`; do the same for each update pass when that helper is
 * present, and run the pass directly on hosts without HMR.
 */
function runOutsideHmrTransaction(ctx, operation) {
  const executing = ctx.get('hmr')?.executing
  return typeof executing?.exit === 'function' ? executing.exit(operation) : operation()
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {object} config - Config values, normally Volatile references from the schema.
 */
export function apply(ctx, config = DEFAULTS) {
  const unknown = unknownConfigFields(config)
  if (unknown.length > 0) {
    throw new Error(`Unknown configuration field${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}`)
  }

  const logger = ctx.logger
  const lifetime = new AbortController()
  let running = false
  let lastRun
  let timer
  let initialCheckDone = false
  let restartPending = false

  const currentConfig = () => readConfig(config)

  function clearTimer() {
    if (timer !== undefined) {
      clearTimeout(timer)
      timer = undefined
    }
  }

  function arm(delay, kind) {
    clearTimer()
    if (lifetime.signal.aborted) return
    timer = setTimeout(() => {
      timer = undefined
      void tick(kind).catch((error) => {
        if (!lifetime.signal.aborted) logger.warn(`auto-update: scheduled check failed: ${messageOf(error)}`)
      })
    }, Math.max(0, delay))
    timer.unref?.()
  }

  function armAfterPass() {
    const settings = currentConfig()
    if (settings.intervalMinutes > 0) {
      arm(settings.intervalMinutes * 60_000, 'scheduled')
    } else {
      clearTimer()
    }
  }

  function armFromConfig() {
    const settings = currentConfig()
    if (!initialCheckDone && settings.checkOnStart) {
      arm(settings.initialDelaySeconds * 1000, 'startup')
    } else if (settings.intervalMinutes > 0) {
      arm(settings.intervalMinutes * 60_000, 'scheduled')
    } else {
      clearTimer()
    }
  }

  async function tick(kind) {
    if (lifetime.signal.aborted) return
    if (running) {
      if (kind === 'startup') initialCheckDone = true
      restartPending = false
      armAfterPass()
      return
    }
    if (kind === 'startup') initialCheckDone = true
    await runOnce(kind === 'startup' ? 'startup' : 'scheduled')
    if (lifetime.signal.aborted) return
    restartPending = false
    armAfterPass()
  }

  function reschedule() {
    if (lifetime.signal.aborted) return
    if (running) {
      restartPending = true
      return
    }
    armFromConfig()
  }

  async function runOnce(reason, options = {}) {
    if (running) return { status: 'busy' }
    running = true
    const settings = currentConfig()
    const signal = options.signal === undefined
      ? lifetime.signal
      : AbortSignal.any([lifetime.signal, options.signal])
    const dryRun = options.dryRun ?? settings.dryRun
    try {
      logger.info(`auto-update: ${reason} check started`)
      const report = await runOutsideHmrTransaction(ctx, () => {
        return runUpdatePass(ctx.pluginManager, settings, { signal, dryRun, logger })
      })
      if (!report.dryRun && !report.aborted) {
        lastRun = { at: new Date().toISOString(), reason, report }
      }
      logger.info(formatReport(report).replace(/\n/g, ' | '))
      return { status: 'done', report }
    } catch (error) {
      if (!signal.aborted) logger.warn(`auto-update: check failed: ${messageOf(error)}`)
      return { status: 'error', error: messageOf(error) }
    } finally {
      running = false
    }
  }

  ctx.effect(() => {
    const off = ctx.on('loader/volatile-update', (paths) => {
      if (!Array.isArray(paths) || !paths.some(path => Array.isArray(path) && TIMING_FIELDS.has(path[0]))) return
      reschedule()
    })
    armFromConfig()
    return () => {
      off?.()
      clearTimer()
      lifetime.abort()
    }
  }, 'auto-update: schedule')

  ctx.inject(['commands'], (scope) => {
    scope.effect(() => scope.commands.register({
      name: 'plugin-update',
      description: 'Check installed plugins for newer versions, update them now, or show the last run',
      input: { hint: '[check|status]' },
      handler: async (invocation) => {
        const mode = invocation.rawInput.trim().toLowerCase()
        if (mode === 'status') {
          return { kind: 'success', text: formatLastRun(lastRun) }
        }
        if (mode !== '' && mode !== 'check') {
          return { kind: 'error', text: 'Usage: /plugin-update [check|status]' }
        }
        const outcome = await runOnce(mode === 'check' ? 'manual preview' : 'manual update', {
          signal: invocation.signal,
          ...(mode === 'check' ? { dryRun: true } : {}),
        })
        if (restartPending) {
          restartPending = false
          reschedule()
        }
        if (outcome.status === 'busy') {
          return {
            kind: 'error',
            text: 'A plugin update check is already running. Wait for it to finish and try again.',
          }
        }
        if (outcome.status === 'error') {
          return { kind: 'error', text: `Plugin update check failed: ${outcome.error}` }
        }
        let text = formatReport(outcome.report)
        if (mode === 'check' && lastRun !== undefined) {
          text += `\n\n${formatLastRun(lastRun)}`
        }
        return {
          kind: outcome.report.failed > 0 || outcome.report.unavailable > 0 ? 'error' : 'success',
          text,
        }
      },
    }), 'auto-update: /plugin-update command')
  })
}
