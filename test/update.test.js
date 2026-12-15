import assert from 'node:assert/strict'
import test from 'node:test'
import { CONFIG_FIELDS, Config, DEFAULTS, readConfig, unknownConfigFields } from '../lib/config.js'
import {
  SELF_NAME,
  describeUpdateResult,
  formatLastRun,
  formatReport,
  runUpdatePass,
  selectUpdateCandidate,
} from '../lib/update.js'

const REGISTRY = 'https://registry.npmjs.org/'

const version = (value, overrides = {}) => ({
  version: value,
  tags: [],
  prerelease: false,
  bundle: true,
  ...overrides,
})

const bundle = (name, overrides = {}) => ({
  name,
  official: false,
  availability: 'profile',
  installed: true,
  enabled: true,
  removable: true,
  optional: false,
  update: 'registry',
  version: '1.0.0',
  rows: [],
  overrides: [],
  ...overrides,
})

const listed = (installed, versions) => ({
  status: 'listed',
  installed,
  registry: REGISTRY,
  attempts: [],
  versions,
  omitted: 0,
})

const parsedConfig = (overrides = {}) => readConfig(Config['~standard'].validate(overrides).value)

test('Config fills defaults and rejects invalid fields', () => {
  const defaults = Config['~standard'].validate(undefined)
  assert.equal(defaults.issues, undefined)
  assert.deepEqual(readConfig(defaults.value), { ...DEFAULTS, exclude: [] })

  const parsed = parsedConfig({ intervalMinutes: 15, exclude: [' alpha ', 'alpha', ''] })
  assert.equal(parsed.intervalMinutes, 15)
  assert.deepEqual(parsed.exclude, ['alpha'])

  for (const field of CONFIG_FIELDS) {
    assert.equal(Config.dict[field].meta.volatile, true, `${field} must be editable live`)
  }

  for (const invalid of [
    { includeSelf: 'yes' },
    { intervalMinutes: -1 },
    { exclude: 'alpha' },
  ]) {
    assert.ok(Config['~standard'].validate(invalid).issues?.length > 0)
  }

  const unknown = Config['~standard'].validate({ unknownField: true })
  assert.deepEqual(unknownConfigFields(unknown.value), ['unknownField'])
})

test('selectUpdateCandidate mirrors the Plugins page preference', () => {
  const list = listed('1.0.0', [
    version('3.0.0', { prerelease: true }),
    version('2.0.0', {
      incompatible: { name: 'x', version: '2.0.0', runtimeVersion: '0.3.0', requirements: {} },
    }),
    version('1.9.0', { deprecated: 'broken' }),
    version('1.8.0', { bundle: false }),
    version('1.7.0'),
  ])
  assert.equal(selectUpdateCandidate(list)?.version, '1.7.0')
  assert.equal(selectUpdateCandidate(list, true)?.version, '3.0.0')
  assert.equal(selectUpdateCandidate({
    status: 'refused',
    problem: 'network',
    reason: 'offline',
    attempts: [],
  }), undefined)
})

test('runUpdatePass updates registry bundles, self last, and skips others', async () => {
  const calls = []
  const bundles = [
    bundle('alpha'),
    bundle('beta'),
    bundle(SELF_NAME, { version: '0.1.0' }),
    bundle('excluded'),
    bundle('git-copy', { update: 'git' }),
    bundle('official-one', { official: true, update: undefined }),
  ]
  const versions = {
    alpha: listed('1.0.0', [version('2.0.0')]),
    beta: listed('1.0.0', []),
    [SELF_NAME]: listed('0.1.0', [version('0.2.0')]),
  }
  const pluginManager = {
    async listBundles() { return bundles },
    async listVersions(name) {
      calls.push(['list', name])
      return versions[name]
    },
    async updateBundle(name, to) {
      calls.push(['update', name, to])
      return {
        from: versions[name].installed,
        to,
        step: 'install',
        result: { changed: true, application: 'applied', stage: 'install', target: name },
      }
    },
  }

  const report = await runUpdatePass(pluginManager, parsedConfig({ exclude: ['excluded'] }), {
    logger: { info() {}, warn() {} },
  })

  assert.deepEqual(calls.filter(([kind]) => kind === 'update').map(([, name]) => name), ['alpha', SELF_NAME])
  assert.deepEqual(calls.filter(([kind]) => kind === 'list').map(([, name]) => name), ['alpha', 'beta', SELF_NAME])
  assert.equal(report.checked, 3)
  assert.equal(report.updated, 2)
  assert.equal(report.upToDate, 1)
  assert.equal(report.entries.length, 3)
})

test('dryRun reports without changing packages', async () => {
  let updates = 0
  const pluginManager = {
    async listBundles() { return [bundle('alpha')] },
    async listVersions() { return listed('1.0.0', [version('2.0.0')]) },
    async updateBundle() { updates += 1 },
  }

  const report = await runUpdatePass(pluginManager, parsedConfig({ dryRun: true }))

  assert.equal(updates, 0)
  assert.equal(report.available, 1)
  assert.equal(report.entries[0].outcome, 'available')
  assert.match(formatReport(report), /Plugin update preview: 1 update\(s\) available/)
})

test('failures do not stop later bundles', async () => {
  const updated = []
  const pluginManager = {
    async listBundles() { return [bundle('alpha'), bundle('beta'), bundle('gamma')] },
    async listVersions(name) {
      if (name === 'alpha') throw new Error('registry offline')
      if (name === 'beta') return listed('1.0.0', [version('2.0.0')])
      return listed('1.0.0', [version('3.0.0')])
    },
    async updateBundle(name, to) {
      if (name === 'beta') {
        return {
          from: '1.0.0',
          to,
          step: 'check',
          result: {
            changed: false,
            application: 'failed',
            stage: 'install',
            target: name,
            error: { code: 'operation-error', diagnostic: 'bad release' },
          },
        }
      }
      updated.push(name)
      return {
        from: '1.0.0',
        to,
        step: 'install',
        result: { changed: true, application: 'applied', stage: 'install', target: name },
      }
    },
  }

  const report = await runUpdatePass(pluginManager, parsedConfig())

  assert.equal(report.failed, 2)
  assert.equal(report.updated, 1)
  assert.deepEqual(updated, ['gamma'])
  assert.match(formatReport(report), /1 updated, 2 failed/)
})

const officialBundle = (overrides = {}) => bundle('@deepseek-ai/dsh-subagent-claude-code', {
  official: true,
  update: undefined,
  version: '0.2.2-rc.1',
  source: '@deepseek-ai/dsh-subagent-claude-code@0.2.2-rc.1',
  installTarget: {
    spec: '@deepseek-ai/dsh-subagent-claude-code@0.3.0-rc.2',
    version: '0.3.0-rc.2',
  },
  ...overrides,
})

test('official profile bundles update through remove and install', async () => {
  const calls = []
  const pluginManager = {
    async listBundles() {
      return [
        officialBundle(),
        officialBundle({
          version: '0.3.0-rc.2',
          source: '@deepseek-ai/dsh-subagent-claude-code@0.3.0-rc.2',
        }),
        officialBundle({ source: 'link:C:/dev/dsh' }),
      ]
    },
    async listVersions() { throw new Error('official bundles do not list registry versions') },
    async removeBundle(name) {
      calls.push(['remove', name])
      return { changed: true, application: 'applied', stage: 'remove', target: name }
    },
    async installBundle(spec, options) {
      calls.push(['install', spec, options])
      return { changed: true, application: 'applied', stage: 'install', target: spec }
    },
  }

  const report = await runUpdatePass(pluginManager, parsedConfig())

  assert.deepEqual(calls, [
    ['remove', '@deepseek-ai/dsh-subagent-claude-code'],
    ['install', '@deepseek-ai/dsh-subagent-claude-code@0.3.0-rc.2', {
      enabled: true,
      saveExact: true,
      expected: { name: '@deepseek-ai/dsh-subagent-claude-code', version: '0.3.0-rc.2' },
    }],
  ])
  assert.equal(report.checked, 1)
  assert.equal(report.available, 1)
  assert.equal(report.updated, 1)
  assert.equal(report.entries[0].to, '0.3.0-rc.2')
})

test('official dryRun previews without removing anything', async () => {
  const calls = []
  const pluginManager = {
    async listBundles() { return [officialBundle()] },
    async removeBundle(name) { calls.push(['remove', name]) },
    async installBundle(spec) { calls.push(['install', spec]) },
  }

  const report = await runUpdatePass(pluginManager, parsedConfig({ dryRun: true }))

  assert.deepEqual(calls, [])
  assert.equal(report.available, 1)
  assert.equal(report.entries[0].outcome, 'available')
  assert.equal(report.entries[0].to, '0.3.0-rc.2')
})

test('a failed official install restores the removed version', async () => {
  const calls = []
  const pluginManager = {
    async listBundles() { return [officialBundle()] },
    async removeBundle(name) {
      calls.push(['remove', name])
      return { changed: true, application: 'applied', stage: 'remove', target: name }
    },
    async installBundle(spec, options) {
      calls.push(['install', spec, options])
      if (spec.endsWith('@0.3.0-rc.2')) {
        return {
          changed: false,
          application: 'failed',
          stage: 'install',
          target: spec,
          error: { code: 'operation-error', diagnostic: 'download failed' },
          pendingBuilds: ['postinstall'],
        }
      }
      return { changed: true, application: 'applied', stage: 'install', target: spec }
    },
  }

  const report = await runUpdatePass(pluginManager, parsedConfig())

  assert.deepEqual(calls.map(([kind, spec]) => [kind, spec]), [
    ['remove', '@deepseek-ai/dsh-subagent-claude-code'],
    ['install', '@deepseek-ai/dsh-subagent-claude-code@0.3.0-rc.2'],
    ['install', '@deepseek-ai/dsh-subagent-claude-code@0.2.2-rc.1'],
  ])
  assert.equal(report.updated, 0)
  assert.equal(report.failed, 1)
  assert.match(report.entries[0].text, /0\.2\.2-rc\.1 restored: download failed/)
  assert.match(report.entries[0].text, /Pending build scripts/)
  assert.match(report.entries[0].text, /postinstall/)
})

test('without HMR an official target installs over a running bundle', async () => {
  const calls = []
  const pluginManager = {
    async listBundles() { return [officialBundle()] },
    async removeBundle(name) {
      calls.push(['remove', name])
      return {
        changed: false,
        application: 'failed',
        stage: 'remove',
        target: name,
        error: { code: 'stop-profile' },
      }
    },
    async installBundle(spec) {
      calls.push(['install', spec])
      return {
        changed: true,
        application: 'restart-required',
        stage: 'install',
        target: spec,
        restartReason: 'no-hmr',
      }
    },
  }

  const report = await runUpdatePass(pluginManager, parsedConfig())

  assert.deepEqual(calls, [
    ['remove', '@deepseek-ai/dsh-subagent-claude-code'],
    ['install', '@deepseek-ai/dsh-subagent-claude-code@0.3.0-rc.2'],
  ])
  assert.equal(report.updated, 1)
  assert.equal(report.restartRequired, 1)
  assert.match(report.entries[0].text, /restart required \(no-hmr\)/)
})

test('describeUpdateResult classifies refusals, restores, and restart-required', () => {
  const check = describeUpdateResult({
    from: '1.0.0',
    to: '2.0.0',
    step: 'check',
    result: {
      changed: false,
      application: 'failed',
      stage: 'install',
      target: 'a',
      error: { code: 'not-bundle' },
    },
  })
  assert.equal(check.outcome, 'failed')
  assert.match(check.text, /not-bundle/)

  const restored = describeUpdateResult({
    from: '1.0.0',
    to: '2.0.0',
    step: 'install',
    result: {
      changed: false,
      application: 'failed',
      stage: 'install',
      target: 'a',
      error: { code: 'operation-error', diagnostic: 'build blocked' },
      pendingBuilds: ['esbuild', 'sharp'],
    },
    restore: { changed: true, application: 'applied', stage: 'install', target: 'a' },
  })
  assert.equal(restored.outcome, 'failed')
  assert.match(restored.text, /1\.0\.0 restored: build blocked/)
  assert.match(restored.text, /Pending build scripts/)
  assert.match(restored.text, /esbuild, sharp/)
  assert.match(restored.text, /Plugins page/)

  const restart = describeUpdateResult({
    from: '1.0.0',
    to: '2.0.0',
    step: 'install',
    result: {
      changed: true,
      application: 'restart-required',
      stage: 'install',
      target: 'a',
      restartReason: 'no-hmr',
    },
  })
  assert.equal(restart.outcome, 'restart-required')
  assert.match(restart.text, /restart required \(no-hmr\)/)
})

test('formatLastRun reports the last completed pass or its absence', () => {
  assert.match(formatLastRun(undefined), /No plugin update pass has completed/)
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
    dryRun: false,
    entries: [],
  }
  const text = formatLastRun({ at: '2026-12-15T06:21:47.000Z', reason: 'scheduled', report })
  assert.match(text, /Last plugin update pass \(scheduled, 2026-12-15T06:21:47\.000Z\)/)
  assert.match(text, /No eligible installed profile bundles were found/)
})
