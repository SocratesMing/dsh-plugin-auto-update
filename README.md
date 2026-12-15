# Automatic plugin updates

A DeepSeek Harness bundle that keeps the installed plugins of the current profile up to date without opening every plugin page. It uses the same `pluginManager` update operations as the **Plugins** page. A small configuration card in the bundle's **Plugins** page changes the check frequency through the Host settings service.

## What it does

- Checks the current profile's installed registry bundles 30 seconds after the plugin starts and then every 6 hours by default.
- Updates third-party registry bundles to the newest version the **Plugins** page would offer first: it must declare a bundle, accept the running DSH version, and not be deprecated. Prereleases are skipped by default; enable `allowPrerelease` to include them.
- Updates official profile bundles installed from a registry to the exact version the running DSH offers when it differs from the installed version. It uses the same remove-then-install operation as the **Plugins** page and restores the old version if the target installation fails.
- Updates eligible bundles one at a time. A failure, including a network failure or a refused update, is recorded and does not stop the remaining bundles.
- Leaves installation-shipped bundles, Git copies, local path or link installations, tarballs, and bundles without a registry source alone. Official bundles installed from a local link are also left alone.
- Never approves package build scripts. If a newer version needs new build-script approval, its update fails and the previous version is restored; approve the script once in the **Plugins** page and let a later check retry.
- Can update itself when installed from a registry. Self-updates run last, and the old instance stops as soon as it is unloaded. Set `includeSelf: false` to prevent this.

The bundle only manages the profile it runs in. Each profile uses its own configuration and scheduler.

## Usage

No per-plugin action is needed. The scheduler starts when the plugin starts, which includes Host startup and installing or reloading the plugin:

| When | What happens |
|---|---|
| 30 seconds after the plugin starts | First check and automatic update |
| Every 360 minutes thereafter | Next check and automatic update |

Optional session commands are also registered when the `commands` service is available:

- `/plugin-update` — check now and install all eligible updates; it follows the `dryRun` configuration.
- `/plugin-update check` — preview available updates without installing anything. When an actual pass has already completed, it also shows that pass.
- `/plugin-update status` — show the last completed update pass held in memory.

Results are written to the Host log. The commands return a summary in the session, including each bundle's old and new version and any failure. The last completed pass is kept in memory by the running plugin; it resets when the Host restarts or this plugin reloads.

### Change the schedule from Plugins

Open **Plugins** → **Automatic plugin updates** and use the **Update check frequency** card. Enter a whole number of minutes from 0 to 10080 and select **Save**. The card saves `intervalMinutes` through the Host settings service, and the running scheduler reschedules immediately without reloading the plugin. `0` turns scheduled checks off; the initial check (when `checkOnStart` is enabled) and `/plugin-update` commands still work.

The other fields in the table below are also live-editable and can be changed in the profile patch if needed.

## Configuration

Override the row in the profile's patch file, `$DSH_HOME/profiles/<profile>/cordis.patch.yml` (in Desktop on Windows this is normally `%USERPROFILE%\.dsh\profiles\<profile>\cordis.patch.yml`):

```yaml
- id: plugin-auto-update
  config:
    intervalMinutes: 60
    exclude:
      - some-plugin
    includeSelf: false
```

| Field | Default | Meaning |
|---|---|---|
| `checkOnStart` | `true` | Run a check after the plugin starts, after `initialDelaySeconds`. |
| `initialDelaySeconds` | `30` | Delay before the first check after the plugin starts. `0` checks immediately. |
| `intervalMinutes` | `360` | Minutes between scheduled checks. `0` disables scheduled checks (the initial check and commands still work). |
| `includeSelf` | `true` | Allow this bundle to update itself. |
| `allowPrerelease` | `false` | Include prerelease versions. |
| `exclude` | `[]` | Package names to leave untouched. |
| `dryRun` | `false` | Check and report without installing. `/plugin-update check` always previews. |

The configuration is validated when the plugin starts. Unknown fields are rejected, so a typo fails this plugin's activation instead of being silently ignored. All fields are declared live, so changes apply to the running plugin without reloading it.

## Limitations

- Automatic updates cover registry-installed profile dependencies only, including official dependencies installed from a registry. The updater does not discover marketplace entries that are not installed and does not choose a Git commit for Git-installed copies.
- Plugin Manager updates can unload and reload the updated bundle's plugins. With HMR the change applies immediately; without HMR the result says a restart is required.
- A package operation requires pnpm to be available exactly as it is for the **Plugins** page.
- The automatic scheduler never resumes an update that was interrupted by a Host shutdown; the next check tries again.
- The last completed pass is held in memory only and resets when the Host restarts or this plugin reloads; per-pass results remain in the Host log.
- The updater does not add a results dashboard or push notifications; the configuration card only edits the frequency. Use `/plugin-update status`, `/plugin-update check`, or Host logs to inspect results.
- Command output and Host log lines are English-only.

For npm and community-index publishing steps, see [PUBLISHING.md](PUBLISHING.md).

## 中文说明

该插件用于保持当前配置档案中已安装插件为最新版本，无需逐个进入插件页面点击更新。

- 插件启动约 30 秒后自动检查一次（Host 启动、安装或重新加载插件时都会重新计时），之后默认每 6 小时检查一次。
- 第三方注册表插件包自动选择 **插件（Plugins）** 页面会优先推荐的版本：声明了 bundle、兼容当前 DSH，且未标记为已弃用。默认跳过预发布版本；设置 `allowPrerelease: true` 后才包含。
- 通过注册表安装的官方插件包，如果当前 DSH 提供的目标版本与已安装版本不同，会自动按 **Plugins** 页面的方式先移除旧版本再安装目标版本；目标安装失败时会恢复旧版本。
- 仅更新当前配置档案中通过注册表安装的插件包；随 DSH 随附安装的包、Git 安装、本地路径/链接安装、tarball 以及没有注册表来源的插件不会自动更新。本地链接安装的官方包也不会自动更新。
- 不自动批准安装脚本。若新版本需要新的构建脚本授权，本次更新会失败并恢复旧版本；在插件页面批准一次后，下次检查会重试。
- 从注册表安装时，本插件也可以更新自身，并把自己排在最后更新；设置 `includeSelf: false` 可关闭。
- 在会话中可使用 `/plugin-update` 立即检查并更新，或使用 `/plugin-update check` 仅预览；若已有实际更新记录，预览也会附带上一次结果。使用 `/plugin-update status` 查看当前 Host 进程内存中最近一次完成的更新。

### 在插件页设置频率

打开 **插件（Plugins）** → **插件自动更新**，在 **更新检查频率** 卡片中输入 0–10080 之间的整数分钟数并点击 **保存**。该值通过 Host 设置服务写入 `intervalMinutes`，运行中的调度器会立即按新频率重新计时，无需重新加载插件。设置为 `0` 会关闭定时检查，启动检查（启用 `checkOnStart` 时）和 `/plugin-update` 命令仍然可用。

下表中的其他字段同样是可热更新的，需要时可在配置档案的 patch 中调整。

相关配置字段（在配置档案的 `$DSH_HOME/profiles/<profile>/cordis.patch.yml` 中覆盖对应行；Windows Desktop 通常为 `%USERPROFILE%\.dsh\profiles\<profile>\cordis.patch.yml`）：

| 字段 | 默认值 | 含义 |
|---|---|---|
| `checkOnStart` | `true` | 插件启动后是否检查并更新。 |
| `initialDelaySeconds` | `30` | 插件启动后首次检查的延迟秒数。 |
| `intervalMinutes` | `360` | 定时检查间隔分钟数；`0` 关闭定时检查。 |
| `includeSelf` | `true` | 是否允许本插件更新自身。 |
| `allowPrerelease` | `false` | 是否允许预发布版本。 |
| `exclude` | `[]` | 不参与更新的插件包名列表。 |
| `dryRun` | `false` | 只检查并报告，不安装更新。 |

配置在插件启动时校验；未知字段会被拒绝，拼写错误不会被静默忽略。更新结果写入 Host 日志，会话命令会直接返回摘要。`/plugin-update status` 显示的上次结果仅保存在当前 Host 进程内存中，Host 重启或本插件重新加载后会清空；每次运行的记录仍可在 Host 日志中查看。更新期间插件可能被重新加载，未启用 HMR 时需要重启 Host 才会生效。命令输出和日志为英文。

发布到 npm 和社区插件索引的步骤见 [PUBLISHING.md](PUBLISHING.md)。

## License / 许可证

MIT. See [LICENSE](LICENSE) / 见 [LICENSE](LICENSE)。
