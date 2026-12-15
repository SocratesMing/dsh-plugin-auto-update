import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { Config, apply } from '../index.js'

function createContext(pluginManager, { hmr } = {}) {
  const cleanups = []
  const commands = []
  const listeners = new Map()
  const commandScope = {
    effect(run) { return run() },
    commands: {
      register(definition) {
        commands.push(definition)
        return () => {}
      },
    },
  }
  const logger = {
    messages: [],
    info(text) { this.messages.push(['info', text]) },
    warn(text) { this.messages.push(['warn', text]) },
    debug() {},
  }
  const ctx = {
    logger,
    pluginManager,
    get(service) {
      return service === 'hmr' ? hmr : undefined
    },
    on(event, listener) {
      const listenersForEvent = listeners.get(event) ?? new Set()
      listenersForEvent.add(listener)
      listeners.set(event, listenersForEvent)
      return () => {
        listenersForEvent.delete(listener)
      }
    },
    effect(run) {
      const value = run()
      if (typeof value === 'function') cleanups.push(value)
      return value
    },
    inject(dependencies, callback) {
      if (dependencies.includes('commands')) callback(commandScope)
    },
  }
  return {
    ctx,
    commands,
    logger,
    emit(event, ...args) {
      for (const listener of [...(listeners.get(event) ?? [])]) listener(...args)
    },
    dispose() {
      for (const cleanup of cleanups) cleanup()
    },
  }
}

function createPluginManager(updateCalls) {
  return {
    async listBundles() {
      return [{
        name: 'alpha',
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
      }]
    },
    async listVersions() {
      return {
        status: 'listed',
        installed: '1.0.0',
        registry: null,
        attempts: [],
        versions: [{ version: '2.0.0', tags: [], prerelease: false, bundle: true }],
        omitted: 0,
      }
    },
    async updateBundle(name, to) {
      updateCalls.push([name, to])
      return {
        from: '1.0.0',
        to,
        step: 'install',
        result: { changed: true, application: 'applied', stage: 'install', target: name },
      }
    },
  }
}

test('apply registers /plugin-update and supports preview and update', async () => {
  const updateCalls = []
  const { ctx, commands, dispose } = createContext(createPluginManager(updateCalls))
  const config = Config['~standard'].validate({ checkOnStart: false, intervalMinutes: 0 }).value

  apply(ctx, config)

  assert.equal(commands.length, 1)
  assert.equal(commands[0].name, 'plugin-update')
  assert.deepEqual(commands[0].input, { hint: '[check|status]' })

  const preview = await commands[0].handler({
    rawInput: 'check',
    signal: new AbortController().signal,
  })
  assert.equal(preview.kind, 'success')
  assert.match(preview.text, /Plugin update preview/)
  assert.match(preview.text, /1 update\(s\) available/)
  assert.deepEqual(updateCalls, [])

  const beforeAnyPass = await commands[0].handler({
    rawInput: 'status',
    signal: new AbortController().signal,
  })
  assert.equal(beforeAnyPass.kind, 'success')
  assert.match(beforeAnyPass.text, /No plugin update pass has completed/)

  const applied = await commands[0].handler({
    rawInput: '',
    signal: new AbortController().signal,
  })
  assert.equal(applied.kind, 'success')
  assert.match(applied.text, /Plugin update run: 1 updated/)
  assert.deepEqual(updateCalls, [['alpha', '2.0.0']])

  const status = await commands[0].handler({
    rawInput: 'status',
    signal: new AbortController().signal,
  })
  assert.equal(status.kind, 'success')
  assert.match(status.text, /Last plugin update pass \(manual update,/)
  assert.match(status.text, /1 updated/)

  const invalid = await commands[0].handler({
    rawInput: 'now',
    signal: new AbortController().signal,
  })
  assert.equal(invalid.kind, 'error')
  assert.match(invalid.text, /Usage: \/plugin-update \[check\|status\]/)

  dispose()
})

test('apply runs update passes outside the inherited HMR transaction', async () => {
  const updateCalls = []
  let exits = 0
  const hmr = {
    executing: {
      exit(operation) {
        exits += 1
        return operation()
      },
    },
  }
  const { ctx, commands, dispose } = createContext(createPluginManager(updateCalls), { hmr })
  const config = Config['~standard'].validate({ checkOnStart: false, intervalMinutes: 0 }).value

  apply(ctx, config)
  const result = await commands[0].handler({
    rawInput: '',
    signal: new AbortController().signal,
  })

  assert.equal(result.kind, 'success')
  assert.equal(exits, 1)
  assert.deepEqual(updateCalls, [['alpha', '2.0.0']])
  dispose()
})

test('apply rejects unknown configuration fields', () => {
  const { ctx, dispose } = createContext(createPluginManager([]))
  const config = Config['~standard'].validate({ typo: true }).value

  assert.throws(() => apply(ctx, config), /Unknown configuration field/)
  dispose()
})

test('changing intervalMinutes reschedules the next automatic check', async (t) => {
  mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => mock.timers.reset())

  let interval = 60
  let checks = 0
  const pluginManager = {
    async listBundles() {
      checks += 1
      return []
    },
    async listVersions() { throw new Error('unexpected listVersions') },
    async updateBundle() { throw new Error('unexpected updateBundle') },
  }
  const { ctx, dispose, emit } = createContext(pluginManager)
  const config = {
    checkOnStart: true,
    initialDelaySeconds: 0,
    intervalMinutes: { get: () => interval },
    includeSelf: true,
    allowPrerelease: false,
    exclude: [],
    dryRun: false,
  }
  const flush = () => new Promise(resolve => setImmediate(resolve))

  try {
    apply(ctx, config)

    mock.timers.tick(0)
    await flush()
    assert.equal(checks, 1)

    mock.timers.tick(60 * 60_000)
    await flush()
    assert.equal(checks, 2)

    interval = 1
    emit('loader/volatile-update', [['intervalMinutes']])
    mock.timers.tick(59_999)
    await flush()
    assert.equal(checks, 2)
    mock.timers.tick(1)
    await flush()
    assert.equal(checks, 3)

    interval = 0
    emit('loader/volatile-update', [['intervalMinutes']])
    mock.timers.tick(2 * 60 * 60_000)
    await flush()
    assert.equal(checks, 3)
  } finally {
    dispose()
  }
})
