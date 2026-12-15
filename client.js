/**
 * Browser half: registers the configuration card that lets a user change the automatic plugin update frequency
 * from the bundle's page in the Plugins tab. Values are read and written through the Host settings form service.
 */
window.__ModuleLoader__.load({
  id: '@suzumu888/dsh-plugin-auto-update',
  factory(require) {
    const React = require('react')
    const { createElement: h, useEffect, useState, useSyncExternalStore } = React

    const PACKAGE_NAME = '@suzumu888/dsh-plugin-auto-update'
    const ROW_ID = 'plugin-auto-update'
    const LOCALE_NAMESPACE = 'dsh-plugin-auto-update-config'
    const SLOT_NAME = 'plugins.bundle.config'
    const DEFAULT_INTERVAL = 360
    const MIN_INTERVAL = 0
    const MAX_INTERVAL = 10080
    const INPUT_ID = 'dsh-auto-update-config-interval'
    const HINT_ID = 'dsh-auto-update-config-interval-hint'

    const DICT = {
      en: {
        title: 'Update check frequency',
        intro: 'Choose how often this profile checks installed plugins for updates. Changes are saved to the profile configuration and apply without restarting the plugin.',
        label: 'Check every',
        unit: 'minutes',
        hint: '0 disables scheduled checks. The initial check (when checkOnStart is enabled) and /plugin-update commands still work.',
        current: 'Current schedule: {value}.',
        'frequency.off': 'off',
        'frequency.minute': 'every minute',
        'frequency.minutes': 'every {count} minutes',
        'frequency.hour': 'every hour',
        'frequency.hours': 'every {count} hours',
        'frequency.day': 'every day',
        'frequency.days': 'every {count} days',
        'action.save': 'Save',
        'action.saving': 'Saving…',
        'state.loading': 'Reading the current schedule…',
        'state.unavailable': 'The Host is not serving this plugin\'s configuration form right now. It may return after the plugin reloads.',
        'state.readOnly': 'The configuration is read-only, so this setting cannot be changed here.',
        'error.invalid': 'Enter a whole number from 0 to 10080.',
        'notice.saved': 'Saved. The new schedule applies immediately.',
        'notice.rejected': 'The Host rejected the change. A higher-priority configuration layer may override this value.',
        'notice.transportError': 'Could not save the change.',
      },
      zh: {
        title: '更新检查频率',
        intro: '选择当前配置档案多久检查一次已安装插件的更新。修改会保存到配置档案，并立即生效，无需重启插件。',
        label: '检查间隔',
        unit: '分钟',
        hint: '设置为 0 会关闭定时检查；启动检查（启用 checkOnStart 时）和 /plugin-update 命令仍然可用。',
        current: '当前设置：{value}。',
        'frequency.off': '已关闭',
        'frequency.minute': '每分钟一次',
        'frequency.minutes': '每 {count} 分钟一次',
        'frequency.hour': '每小时一次',
        'frequency.hours': '每 {count} 小时一次',
        'frequency.day': '每天一次',
        'frequency.days': '每 {count} 天一次',
        'action.save': '保存',
        'action.saving': '正在保存…',
        'state.loading': '正在读取当前设置…',
        'state.unavailable': '宿主当前没有提供本插件的配置表单，插件重新加载后可能会恢复。',
        'state.readOnly': '当前配置为只读，无法在这里修改。',
        'error.invalid': '请输入 0 到 10080 之间的整数。',
        'notice.saved': '已保存，新设置立即生效。',
        'notice.rejected': '宿主拒绝了此次修改，可能有更高优先级的配置层覆盖了该值。',
        'notice.transportError': '保存失败。',
      },
    }

    const CSS = [
      '.dsh-auto-update-config {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  padding: 16px;',
      '  border: .5px solid var(--dsw-alias-border-l1, color-mix(in srgb, currentColor 14%, transparent));',
      '  border-radius: 12px;',
      '  background: var(--dsw-alias-bg-layer-1, transparent);',
      '  color: var(--dsw-alias-label-primary, inherit);',
      '  font-size: 13px;',
      '  line-height: 1.5;',
      '}',
      '.dsh-auto-update-config-title { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.4; }',
      '.dsh-auto-update-config-intro { margin: 0; color: var(--dsw-alias-label-secondary, color-mix(in srgb, currentColor 70%, transparent)); }',
      '.dsh-auto-update-config-field {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 6px;',
      '  padding-top: 12px;',
      '  border-top: .5px solid var(--dsw-alias-border-l1, color-mix(in srgb, currentColor 14%, transparent));',
      '}',
      '.dsh-auto-update-config-label { font-weight: 500; }',
      '.dsh-auto-update-config-controls { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }',
      '.dsh-auto-update-config-input {',
      '  box-sizing: border-box;',
      '  width: 120px;',
      '  height: 34px;',
      '  padding: 0 10px;',
      '  border: .5px solid var(--dsw-alias-border-l2, color-mix(in srgb, currentColor 22%, transparent));',
      '  border-radius: 8px;',
      '  background: var(--dsw-alias-bg-layer-2, transparent);',
      '  color: inherit;',
      '  font: inherit;',
      '  font-size: 13px;',
      '}',
      '.dsh-auto-update-config-input:focus-visible,',
      '.dsh-auto-update-config-button:focus-visible {',
      '  outline: 2px solid var(--dsw-alias-brand-primary, currentColor);',
      '  outline-offset: 1px;',
      '}',
      '.dsh-auto-update-config-input:disabled,',
      '.dsh-auto-update-config-button:disabled {',
      '  opacity: .4;',
      '  cursor: not-allowed;',
      '}',
      '.dsh-auto-update-config-unit { color: var(--dsw-alias-label-secondary, color-mix(in srgb, currentColor 70%, transparent)); }',
      '.dsh-auto-update-config-button {',
      '  box-sizing: border-box;',
      '  height: 34px;',
      '  padding: 0 14px;',
      '  border: .5px solid var(--dsw-alias-brand-primary, currentColor);',
      '  border-radius: 8px;',
      '  background: transparent;',
      '  color: var(--dsw-alias-brand-primary, currentColor);',
      '  font: inherit;',
      '  font-size: 13px;',
      '  cursor: pointer;',
      '}',
      '.dsh-auto-update-config-button:hover:not(:disabled) {',
      '  background: color-mix(in srgb, var(--dsw-alias-brand-primary, currentColor) 8%, transparent);',
      '}',
      '.dsh-auto-update-config-hint,',
      '.dsh-auto-update-config-status {',
      '  margin: 0;',
      '  max-width: 70ch;',
      '  font-size: 12px;',
      '  line-height: 1.5;',
      '  color: var(--dsw-alias-label-secondary, color-mix(in srgb, currentColor 70%, transparent));',
      '}',
      '.dsh-auto-update-config-error { color: var(--dsw-alias-state-error-primary, currentColor); }',
      '.dsh-auto-update-config-notice { margin: 0; font-size: 12px; }',
      '.dsh-auto-update-config-notice[data-tone="success"] { color: var(--dsw-alias-state-success-primary, currentColor); }',
      '.dsh-auto-update-config-notice[data-tone="error"] { color: var(--dsw-alias-state-error-primary, currentColor); }',
    ].join('\n')

    function resolveNamespace(forms) {
      try {
        const described = forms?.describe?.()
        const namespaces = described?.getSnapshot?.()?.view?.namespaces
        if (Array.isArray(namespaces)) {
          if (namespaces.some(entry => entry?.ns === ROW_ID)) return ROW_ID
          const candidates = namespaces.filter(entry =>
            entry?.value !== null && typeof entry?.value === 'object' && 'intervalMinutes' in entry.value)
          if (candidates.length === 1 && typeof candidates[0].ns === 'string') return candidates[0].ns
        }
      } catch {
        // The mirror is not ready yet; the row id is the normal namespace.
      }
      return ROW_ID
    }

    function frequencyText(minutes, t) {
      if (minutes === 0) return t('frequency.off')
      if (minutes % 1440 === 0) {
        const count = minutes / 1440
        return count === 1 ? t('frequency.day') : t('frequency.days', { count })
      }
      if (minutes % 60 === 0) {
        const count = minutes / 60
        return count === 1 ? t('frequency.hour') : t('frequency.hours', { count })
      }
      return minutes === 1 ? t('frequency.minute') : t('frequency.minutes', { count: minutes })
    }

    return {
      name: 'dsh-plugin-auto-update-config',
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        ctx.effect(() => ctx.locale.register(LOCALE_NAMESPACE, DICT), 'auto-update: locale')
        const boundT = ctx.locale.bind(LOCALE_NAMESPACE)
        const t = (key, params) => {
          try {
            return boundT(key, params)
          } catch {
            return key
          }
        }

        let form
        try {
          form = ctx.configForms.get(resolveNamespace(ctx.configForms))
        } catch (error) {
          console.warn(`auto-update: configuration form unavailable: ${error?.message ?? error}`)
        }

        const subscribe = (listener) => (form === undefined ? () => {} : form.subscribe(listener))
        const getSnapshot = () => (form === undefined ? undefined : form.getSnapshot())

        function Card() {
          const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
          const [draft, setDraft] = useState('')
          const [touched, setTouched] = useState(false)
          const [saving, setSaving] = useState(false)
          const [notice, setNotice] = useState(undefined)

          const ready = snapshot?.status === 'ready'
          const writable = ready && snapshot.writable === true
          const current = ready && typeof snapshot.value?.intervalMinutes === 'number'
            ? snapshot.value.intervalMinutes
            : DEFAULT_INTERVAL

          useEffect(() => {
            if (!ready || touched) return undefined
            setDraft(String(current))
            return undefined
          }, [ready, current, touched])

          const parsed = Number(draft)
          const valid = draft.trim() !== ''
            && Number.isInteger(parsed)
            && parsed >= MIN_INTERVAL
            && parsed <= MAX_INTERVAL
          const dirty = valid && parsed !== current
          const canSave = writable && valid && dirty && !saving

          const save = async () => {
            if (!canSave || form === undefined) return
            setSaving(true)
            setNotice(undefined)
            try {
              const accepted = await form.set('intervalMinutes', parsed)
              if (accepted === true) {
                setTouched(false)
                setNotice({ tone: 'success', key: 'notice.saved' })
              } else {
                setNotice({ tone: 'error', key: 'notice.rejected' })
              }
            } catch (error) {
              setNotice({
                tone: 'error',
                key: 'notice.transportError',
                detail: String(error?.message ?? error),
              })
            } finally {
              setSaving(false)
            }
          }

          const statusKey = snapshot === undefined
            ? 'state.unavailable'
            : snapshot.status === 'loading'
              ? 'state.loading'
              : snapshot.status === 'unavailable'
                ? 'state.unavailable'
                : writable
                  ? undefined
                  : 'state.readOnly'

          const noticeText = notice === undefined
            ? undefined
            : `${t(notice.key)}${notice.detail === undefined ? '' : ` ${notice.detail}`}`

          return h('div', { className: 'dsh-auto-update-config' },
            h('style', null, CSS),
            h('h3', { className: 'dsh-auto-update-config-title' }, t('title')),
            h('p', { className: 'dsh-auto-update-config-intro' }, t('intro')),
            ready
              ? h('div', { className: 'dsh-auto-update-config-field' },
                  h('label', { className: 'dsh-auto-update-config-label', htmlFor: INPUT_ID }, t('label')),
                  h('div', { className: 'dsh-auto-update-config-controls' },
                    h('input', {
                      id: INPUT_ID,
                      className: 'dsh-auto-update-config-input',
                      type: 'number',
                      min: MIN_INTERVAL,
                      max: MAX_INTERVAL,
                      step: 1,
                      value: draft,
                      disabled: !writable || saving,
                      'aria-describedby': HINT_ID,
                      'aria-invalid': touched && !valid ? true : undefined,
                      onChange: (event) => {
                        setDraft(event.target.value)
                        setTouched(true)
                        setNotice(undefined)
                      },
                      onKeyDown: (event) => {
                        if (event.key !== 'Enter') return
                        event.preventDefault()
                        void save()
                      },
                    }),
                    h('span', { className: 'dsh-auto-update-config-unit' }, t('unit')),
                    h('button', {
                      type: 'button',
                      className: 'dsh-auto-update-config-button',
                      disabled: !canSave,
                      onClick: () => { void save() },
                    }, saving ? t('action.saving') : t('action.save')),
                  ),
                  h('p', { id: HINT_ID, className: 'dsh-auto-update-config-hint' }, t('hint')),
                  touched && !valid
                    ? h('p', { className: 'dsh-auto-update-config-error', role: 'alert' }, t('error.invalid'))
                    : null,
                  h('p', { className: 'dsh-auto-update-config-status' },
                    t('current', { value: frequencyText(current, t) })),
                )
              : null,
            noticeText === undefined
              ? null
              : h('p', {
                  className: 'dsh-auto-update-config-notice',
                  'data-tone': notice.tone,
                  role: notice.tone === 'error' ? 'alert' : 'status',
                }, noticeText),
            statusKey === undefined
              ? null
              : h('p', { className: 'dsh-auto-update-config-status', role: 'status' }, t(statusKey)),
          )
        }

        ctx.slots.inject(SLOT_NAME, () => ctx.slots.register({
          name: SLOT_NAME,
          key: PACKAGE_NAME,
          locale: LOCALE_NAMESPACE,
        }, Card))
      },
    }
  },
})
