import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'

const SOURCE = readFileSync(new URL('../client.js', import.meta.url), 'utf8')

function loadClient() {
  let registration
  const window = {
    __ModuleLoader__: {
      load(value) {
        registration = value
      },
    },
  }
  vm.runInNewContext(SOURCE, { window, console, setTimeout, clearTimeout }, { filename: 'client.js' })
  assert.equal(registration?.id, '@suzumu888/dsh-plugin-auto-update')

  const React = {
    createElement: () => null,
    useState: () => [undefined, () => {}],
    useEffect: () => {},
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  return registration.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected require: ${name}`)
  })
}

test('client registers the bundle configuration card and config form namespace', () => {
  const plugin = loadClient()
  assert.equal(plugin.name, 'dsh-plugin-auto-update-config')
  assert.deepEqual([...plugin.inject], ['slots', 'locale', 'configForms'])

  const localeCalls = []
  const formNamespaces = []
  const slotInjections = []
  const slotRegistrations = []
  const effects = []
  const ctx = {
    locale: {
      register(namespace, dict) {
        localeCalls.push({ namespace, dict })
        return () => {}
      },
      bind(namespace) {
        return (key, params) => `${namespace}:${key}${params ? JSON.stringify(params) : ''}`
      },
    },
    configForms: {
      get(namespace) {
        formNamespaces.push(namespace)
        return {
          getSnapshot: () => undefined,
          subscribe: () => () => {},
          set: async () => true,
        }
      },
      describe: () => undefined,
    },
    slots: {
      inject(name, callback) {
        slotInjections.push(name)
        return callback()
      },
      register(options, component) {
        slotRegistrations.push({ options, component })
        return () => {}
      },
    },
    effect(run) {
      const disposer = run()
      effects.push(disposer)
      return disposer
    },
  }

  plugin.apply(ctx)

  assert.equal(localeCalls.length, 1)
  assert.equal(localeCalls[0].namespace, 'dsh-plugin-auto-update-config')
  assert.deepEqual(Object.keys(localeCalls[0].dict.en).sort(), Object.keys(localeCalls[0].dict.zh).sort())
  assert.deepEqual(formNamespaces, ['plugin-auto-update'])
  assert.deepEqual(slotInjections, ['plugins.bundle.config'])
  assert.equal(slotRegistrations.length, 1)
  assert.deepEqual({ ...slotRegistrations[0].options }, {
    name: 'plugins.bundle.config',
    key: '@suzumu888/dsh-plugin-auto-update',
    locale: 'dsh-plugin-auto-update-config',
  })
  assert.equal(typeof slotRegistrations[0].component, 'function')

  for (const disposer of effects) {
    if (typeof disposer === 'function') disposer()
  }
})
