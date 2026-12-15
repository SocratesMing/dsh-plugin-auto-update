/** Update selection and execution for the automatic plugin updater. */

export const SELF_NAME = '@suzumu888/dsh-plugin-auto-update'

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function errorText(error) {
  if (error === undefined || error === null) return 'unknown error'
  if (typeof error.diagnostic === 'string' && error.diagnostic !== '') return error.diagnostic
  if (typeof error.code === 'string') return error.code
  return 'unknown error'
}

function pendingBuildHint(change) {
  const pending = Array.isArray(change?.pendingBuilds)
    ? change.pendingBuilds.filter(name => typeof name === 'string' && name !== '')
    : []
  if (pending.length === 0) return ''
  const names = pending.slice(0, 5).join(', ')
  const more = pending.length > 5 ? ` (+${pending.length - 5} more)` : ''
  return ` Pending build scripts (approve them in the Plugins page, then retry there): ${names}${more}.`
}

/**
 * Pick the release the built-in Plugins page would offer first: the newest version that declares a bundle,
 * accepts the running DSH version, and is neither deprecated nor a prerelease.
 * @param {object} list - PluginVersionList from pluginManager.listVersions.
 * @param {boolean} allowPrerelease - whether prerelease versions may be installed.
 * @returns {object | undefined} the candidate version entry.
 */
export function selectUpdateCandidate(list, allowPrerelease = false) {
  if (list.status !== 'listed') return undefined
  return list.versions.find(version =>
    version.bundle === true
    && version.incompatible === undefined
    && version.deprecated === undefined
    && (allowPrerelease || version.prerelease !== true))
}

/**
 * Turn one updateBundle result into a concise outcome for logs and /plugin-update.
 * @param {object} result - PluginUpdateResult from pluginManager.updateBundle.
 * @returns {{ outcome: 'updated' | 'restart-required' | 'failed', text: string }}
 */
export function describeUpdateResult(result) {
  if (result.step === 'check') {
    return { outcome: 'failed', text: `update refused: ${errorText(result.result?.error)}` }
  }
  if (result.step === 'remove') {
    return { outcome: 'failed', text: `removing the installed version failed: ${errorText(result.result?.error)}` }
  }
  const change = result.result
  const failed = change === undefined || change.application === 'failed' || change.application === 'cancelled'
  if (!failed) {
    if (change.application === 'restart-required') {
      return { outcome: 'restart-required', text: `updated; restart required (${change.restartReason ?? 'unknown reason'})` }
    }
    return { outcome: 'updated', text: 'updated' }
  }
  const reason = errorText(change?.error)
  const buildHint = pendingBuildHint(change)
  if (result.restore === undefined) {
    return { outcome: 'failed', text: `installation failed; the installed version was kept: ${reason}.${buildHint}` }
  }
  if (result.restore.application === 'failed' || result.restore.application === 'cancelled') {
    return {
      outcome: 'failed',
      text: `installation failed (${reason}); restoring ${result.from} also failed: ${errorText(result.restore.error)}.${buildHint}`,
    }
  }
  return { outcome: 'failed', text: `installation failed; ${result.from} restored: ${reason}.${buildHint}` }
}

function compareTargets(left, right) {
  if (left.name === SELF_NAME && right.name !== SELF_NAME) return 1
  if (right.name === SELF_NAME && left.name !== SELF_NAME) return -1
  return left.name.localeCompare(right.name)
}

const NON_REGISTRY_SOURCE = /^(?:link:|file:|git\+|git:|https?:|github:|gitlab:|bitbucket:|npm:)/i

function isRegistrySource(bundle) {
  return typeof bundle.source === 'string' && bundle.source !== '' && !NON_REGISTRY_SOURCE.test(bundle.source)
}

function officialUpdateTarget(bundle) {
  if (bundle.official !== true || bundle.installed !== true || bundle.availability !== 'profile' || bundle.readOnlyReason !== undefined) {
    return undefined
  }
  const target = bundle.installTarget
  if (target === undefined || typeof target.spec !== 'string' || typeof target.version !== 'string') return undefined
  if (typeof bundle.version !== 'string' || bundle.version === target.version) return undefined
  if (target.spec.startsWith('link:') || !isRegistrySource(bundle)) return undefined
  return target
}

function targetBundles(bundles, config) {
  const excluded = new Set(config.exclude)
  return bundles
    .filter(bundle => bundle.installed === true
      && bundle.availability === 'profile'
      && bundle.readOnlyReason === undefined
      && !excluded.has(bundle.name)
      && (config.includeSelf || bundle.name !== SELF_NAME)
      && (bundle.update === 'registry' || officialUpdateTarget(bundle) !== undefined))
    .sort(compareTargets)
}

function recordOutcome(report, logger, name, from, to, described) {
  if (described.outcome === 'failed') {
    report.failed += 1
    logger?.warn(`auto-update: ${name}: ${described.text}`)
  } else {
    report.updated += 1
    if (described.outcome === 'restart-required') report.restartRequired += 1
    logger?.info(`auto-update: ${name}: ${described.text}`)
  }
  report.entries.push({
    name,
    ...(from === undefined ? {} : { from }),
    to,
    outcome: described.outcome,
    text: described.text,
  })
}

function failedChange(error) {
  return {
    changed: false,
    application: 'failed',
    stage: 'install',
    target: '',
    error: { code: 'operation-error', diagnostic: messageOf(error) },
  }
}

async function restoreOfficialInstall(pluginManager, bundle, enabled) {
  const spec = `${bundle.name}@${bundle.version}`
  try {
    return await pluginManager.installBundle(spec, { enabled, saveExact: true })
  } catch (error) {
    return failedChange(error)
  }
}

/**
 * Update an official profile bundle to the exact target its installation offers. The target is installed through
 * the same remove-then-install path the Plugins page uses. When the old version was removed and the target fails,
 * install the old version again; without HMR a running bundle is not removed and the target is installed over it.
 * @param {object} pluginManager - live ctx.pluginManager service.
 * @param {object} bundle - BundleInfo of the installed official bundle.
 * @param {{ spec: string, version: string }} target - its installTarget.
 * @returns {Promise<{ outcome: 'updated' | 'restart-required' | 'failed', text: string }>}
 */
async function updateOfficialBundle(pluginManager, bundle, target) {
  const from = bundle.version
  const enabled = bundle.enabled === true
  const options = { enabled, saveExact: true, expected: { name: bundle.name, version: target.version } }
  let removal
  try {
    removal = await pluginManager.removeBundle(bundle.name)
  } catch (error) {
    return { outcome: 'failed', text: `removing the installed version failed: ${messageOf(error)}` }
  }
  if (removal.application === 'failed' || removal.application === 'cancelled') {
    if (removal.error?.code !== 'stop-profile') {
      return { outcome: 'failed', text: `removing the installed version failed: ${errorText(removal.error)}` }
    }
    // Without HMR a running bundle cannot be removed; install over it, as the Plugins page does.
    try {
      const installed = await pluginManager.installBundle(target.spec, options)
      return describeUpdateResult({ from, to: target.version, step: 'install', result: installed })
    } catch (error) {
      return { outcome: 'failed', text: `update failed: ${messageOf(error)}` }
    }
  }
  let installed
  let thrown
  try {
    installed = await pluginManager.installBundle(target.spec, options)
  } catch (error) {
    thrown = error
  }
  if (installed !== undefined && installed.application !== 'failed' && installed.application !== 'cancelled') {
    return describeUpdateResult({ from, to: target.version, step: 'install', result: installed })
  }
  const restore = await restoreOfficialInstall(pluginManager, bundle, enabled)
  const failedResult = installed === undefined
    ? { ...failedChange(thrown), target: bundle.name }
    : installed
  return describeUpdateResult({ from, to: target.version, step: 'install', result: failedResult, restore })
}

/**
 * Check every eligible installed profile bundle, and install its update unless dryRun is set. Third-party registry
 * bundles use the newest eligible release; official bundles use the exact target the running installation offers.
 * One bundle's failure is recorded and does not stop the remaining bundles.
 * @param {object} pluginManager - live ctx.pluginManager service.
 * @param {object} config - validated plugin configuration.
 * @param {{ signal?: AbortSignal, logger?: object, dryRun?: boolean }} runtime - cancellation and reporting.
 * @returns {Promise<object>} the run report.
 */
export async function runUpdatePass(pluginManager, config, runtime = {}) {
  const { signal, logger } = runtime
  const dryRun = runtime.dryRun ?? config.dryRun
  const report = {
    checked: 0,
    updated: 0,
    restartRequired: 0,
    available: 0,
    upToDate: 0,
    noCandidate: 0,
    unavailable: 0,
    failed: 0,
    aborted: false,
    dryRun,
    entries: [],
  }
  const bundles = await pluginManager.listBundles()
  const targets = targetBundles(bundles, config)
  report.checked = targets.length
  if (targets.length === 0) {
    logger?.info('auto-update: no eligible installed profile bundles to check')
    return report
  }
  logger?.info(`auto-update: checking ${targets.length} installed profile bundle(s)`)
  for (const bundle of targets) {
    if (signal?.aborted) {
      report.aborted = true
      break
    }
    const bundleVersion = typeof bundle.version === 'string' ? bundle.version : undefined
    if (bundle.update === 'registry') {
      let list
      try {
        list = await pluginManager.listVersions(bundle.name, {}, signal)
      } catch (error) {
        if (signal?.aborted) {
          report.aborted = true
          break
        }
        report.failed += 1
        const text = `version check failed: ${messageOf(error)}`
        report.entries.push({ name: bundle.name, ...(bundleVersion === undefined ? {} : { from: bundleVersion }), outcome: 'failed', text })
        logger?.warn(`auto-update: ${bundle.name}: ${text}`)
        continue
      }
      if (list.status !== 'listed') {
        report.unavailable += 1
        report.entries.push({
          name: bundle.name,
          ...(bundleVersion === undefined ? {} : { from: bundleVersion }),
          outcome: 'unavailable',
          text: `${list.problem}: ${list.reason}`,
        })
        continue
      }
      const installed = list.installed ?? bundleVersion
      const candidate = selectUpdateCandidate(list, config.allowPrerelease)
      if (candidate === undefined) {
        if (list.versions.length === 0) {
          report.upToDate += 1
          report.entries.push({
            name: bundle.name,
            ...(installed === undefined ? {} : { from: installed }),
            outcome: 'up-to-date',
            text: 'already at the newest released version',
          })
        } else {
          report.noCandidate += 1
          report.entries.push({
            name: bundle.name,
            ...(installed === undefined ? {} : { from: installed }),
            outcome: 'no-candidate',
            text: `${list.versions.length} newer release(s) skipped (prerelease, deprecated, incompatible, or not a bundle)`,
          })
        }
        continue
      }
      report.available += 1
      if (dryRun) {
        report.entries.push({
          name: bundle.name,
          ...(installed === undefined ? {} : { from: installed }),
          to: candidate.version,
          outcome: 'available',
          text: 'update available; nothing installed (preview)',
        })
        logger?.info(`auto-update: update available: ${bundle.name} ${installed ?? '?'} -> ${candidate.version}`)
        continue
      }
      if (signal?.aborted) {
        report.aborted = true
        break
      }
      logger?.info(`auto-update: updating ${bundle.name} ${installed ?? '?'} -> ${candidate.version}`)
      let result
      try {
        result = await pluginManager.updateBundle(bundle.name, candidate.version, { registry: list.registry })
      } catch (error) {
        report.failed += 1
        const text = `update failed: ${messageOf(error)}`
        report.entries.push({
          name: bundle.name,
          ...(installed === undefined ? {} : { from: installed }),
          to: candidate.version,
          outcome: 'failed',
          text,
        })
        logger?.warn(`auto-update: ${bundle.name}: ${text}`)
        if (signal?.aborted) {
          report.aborted = true
          break
        }
        continue
      }
      recordOutcome(report, logger, bundle.name, installed, candidate.version, describeUpdateResult(result))
      continue
    }
    const target = officialUpdateTarget(bundle)
    if (target === undefined) continue
    report.available += 1
    if (dryRun) {
      report.entries.push({
        name: bundle.name,
        ...(bundleVersion === undefined ? {} : { from: bundleVersion }),
        to: target.version,
        outcome: 'available',
        text: 'update available; nothing installed (preview)',
      })
      logger?.info(`auto-update: update available: ${bundle.name} ${bundleVersion ?? '?'} -> ${target.version}`)
      continue
    }
    if (signal?.aborted) {
      report.aborted = true
      break
    }
    logger?.info(`auto-update: updating ${bundle.name} ${bundleVersion ?? '?'} -> ${target.version} (official target)`)
    const described = await updateOfficialBundle(pluginManager, bundle, target)
    recordOutcome(report, logger, bundle.name, bundleVersion, target.version, described)
  }
  return report
}

/**
 * Render a run report as plain text for logs and the /plugin-update command.
 * @param {object} report - result of runUpdatePass.
 * @returns {string} the summary.
 */
export function formatReport(report) {
  const counts = []
  if (report.dryRun) {
    if (report.available > 0) counts.push(`${report.available} update(s) available`)
  } else if (report.updated > 0) {
    counts.push(`${report.updated} updated${report.restartRequired > 0 ? ` (${report.restartRequired} need restart)` : ''}`)
  }
  if (report.failed > 0) counts.push(`${report.failed} failed`)
  if (report.unavailable > 0) counts.push(`${report.unavailable} unavailable`)
  if (report.upToDate > 0) counts.push(`${report.upToDate} up to date`)
  if (report.noCandidate > 0) counts.push(`${report.noCandidate} no eligible release`)
  const lines = [
    `${report.dryRun ? 'Plugin update preview' : 'Plugin update run'}: ${counts.join(', ') || 'nothing to do'}`,
  ]
  if (report.checked === 0) lines.push('No eligible installed profile bundles were found.')
  for (const entry of report.entries) {
    const versions = entry.from !== undefined && entry.to !== undefined
      ? ` ${entry.from} -> ${entry.to}`
      : entry.from !== undefined
        ? ` ${entry.from}`
        : ''
    lines.push(`- ${entry.name}${versions}: ${entry.text}`)
  }
  if (report.aborted) lines.push('Stopped early because the plugin was unloaded or the command was cancelled.')
  return lines.join('\n')
}

/**
 * Render the most recent completed update pass (not a preview) held in memory by the running Host.
 * @param {{ at: string, reason: string, report: object } | undefined} lastRun - last stored pass.
 * @returns {string} the status text for /plugin-update status.
 */
export function formatLastRun(lastRun) {
  if (lastRun === undefined) {
    return 'No plugin update pass has completed in this Host process yet. Run /plugin-update to check now.'
  }
  return `Last plugin update pass (${lastRun.reason}, ${lastRun.at}):\n${formatReport(lastRun.report)}`
}
