# 发布到 DSH 插件市场

以下步骤用于把本插件发布到 npm 和 DSH 社区插件市场（awesome-dsh-plugin）。发布需要你本人的 npm 与 GitHub 账号；不要在聊天或文件中提供 npm token、GitHub token 等凭据。

## Quick steps (English)

1. Push this directory to a public GitHub repository and add the `dsh-plugin` topic. The package metadata and MIT license are already in place.
2. Run `npm login`, `npm pack --dry-run`, `npm publish --access public`, and verify the published version with `npm view @suzumu888/dsh-plugin-auto-update version`.
3. Install `@suzumu888/dsh-plugin-auto-update@1.1.0` in a clean profile and check the configuration card in **Plugins**.
4. Fork `awesome-dsh-plugin/awesome-dsh-plugin`, add `data/plugins/<owner>__<repo>.yml` using the template below, and open a pull request.
5. For private distribution, host the index JSON yourself instead of submitting the community catalog.

The Chinese sections below contain the complete details and templates.

## 1. 准备 GitHub 仓库

1. 在 GitHub 新建公开仓库，把本目录作为仓库根目录推送。
2. 检查 `package.json` 的发布信息（本仓库已填写）：
   - 没有 `"private": true`；`publishConfig` 已指向公共 npm registry。
   - `repository`、`homepage`、`bugs`、`author`、`license` 均已填写，仓库包含 MIT 的 `LICENSE`。
   - 当前 `files` 已包含运行时文件、`client.js`、`lib/`、`cordis.patch.yml`、locale、图标、README 和本说明。
   - 执行 `npm pack --dry-run` 检查实际打包文件清单。
3. 给仓库加上 GitHub topic `dsh-plugin`。社区收录指南要求仓库有真实可用的代码，并通常要求仓库创建满一天后再提交；具体以提交时的 `contributing.md` 与 CI 为准。

本仓库的 npm 包名是 `@suzumu888/dsh-plugin-auto-update`，GitHub 仓库名仍是 `dsh-plugin-auto-update`。npm 曾以“与现有包 `dsh-plugin-autoupdate` 过于相似”为由拒绝不带 scope 的包名，因此使用 npm 账号的 scope。若后续修改 scope，需要同步修改 `package.json` 的 `name`、`cordis.patch.yml` 中本插件的 `name`、`lib/update.js` 的 `SELF_NAME`、`index.js` 的 `name` 导出、`client.js` 顶层的注册 `id` 和 `PACKAGE_NAME`、测试中的名称断言，以及 README/本说明中的示例名称。

## 2. 发布到 npm

在插件目录执行：

```sh
npm login
npm pack --dry-run
npm publish --access public
npm view @suzumu888/dsh-plugin-auto-update version
```

发布后，用户可以在 DSH 的 **插件（Plugins）** 页面添加 `@suzumu888/dsh-plugin-auto-update`，Discover 索引也才能为这个包列出可安装版本。若 npm 侧配置了发布冷却期（例如 pnpm 的 `minimumReleaseAge`），刚发布的版本可能需要过一段时间才能被普通安装；测试时可先指定精确版本 `@suzumu888/dsh-plugin-auto-update@1.1.0`。

如果本机是通过 `link:` 路径安装的本地版本，它不会自动更新自身，因为插件管理器只对注册表来源的包提供更新。发布后如果要让它也能自更新，请先在 **插件（Plugins）** 页面移除本地安装，再用 npm 包 `@suzumu888/dsh-plugin-auto-update@1.1.0` 重新安装；默认配置 `includeSelf: true` 会把自己排在每轮更新检查的最后。

## 3. 在干净配置档案中验证安装

发布到 npm 之后，在干净的配置档案里安装验证。可以在 DSH 的 **插件（Plugins）** 页面选择添加插件并输入 `@suzumu888/dsh-plugin-auto-update@1.1.0`，或使用：

```sh
dsh plugin --profile <profile> add @suzumu888/dsh-plugin-auto-update@1.1.0
```

确认插件能启用、插件页的“更新检查频率”卡片出现，且保存后配置立即生效。

## 4. 提交到社区插件索引

DSH 本身不内置默认索引源；市场的 **Discover** 页面读取的是用户添加的 index JSON。本机当前配置的索引源是 `https://cdn.jsdelivr.net/npm/dsh-plugin-catalog/index.json`，对应社区目录仓库 `awesome-dsh-plugin/awesome-dsh-plugin`。

向该仓库提交 PR：

1. Fork `awesome-dsh-plugin/awesome-dsh-plugin`。
2. 新增一个文件 `data/plugins/<owner>__<repo>.yml`，例如 `data/plugins/yourname__dsh-plugin-auto-update.yml`，内容如下（不要写注释，注释会成为数据）：

   ```yaml
   url: https://github.com/<owner>/dsh-plugin-auto-update
   name: <owner>/dsh-plugin-auto-update
   category: dev
   description:
     en: Automatically updates installed DeepSeek Harness plugins, including official registry bundles, without opening each plugin.
     zh: 自动更新已安装的 DeepSeek Harness 插件（包括通过注册表安装的官方插件），无需逐个打开插件点击更新。
   ```

   `url` 必须与 GitHub 仓库地址一致；`category` 必须是目录支持的值（这里选的是 `dev`，分类最终由维护者判断）；`description.en` 必填，并且必须是一行、以句号结尾；`description.zh` 可选。
3. 可选：给条目添加市场卡片图标。入口图标必须是 GitHub 图床上的 PNG/JPEG/WebP（不接受 SVG），可放在仓库的 `assets/icon-180.png` 后在 YAML 中写：

   ```yaml
   icon: https://raw.githubusercontent.com/<owner>/dsh-plugin-auto-update/main/assets/icon-180.png
   ```

   本插件包里自带的 `icon.svg` 是 DSH 插件页使用的图标，不能直接作为这里要求的入口图标。
4. 不要手动修改 `README.md` / `README.zh.md`，它们由仓库 CI 从 `data/plugins/*.yml` 生成。
5. 提交 PR。一个 PR 最多新增 3 条条目；仓库地址、文件名、分类、描述格式、图标/预构建包地址会被 CI 检查，功能与描述是否一致由维护者阅读确认。

合并后，社区目录会重新构建，Discover 页面里的插件条目来自该目录。用户需要先在插件页启用实验性的 **自定义插件索引（Custom plugin indexes）** 才能看到 Discover（本机配置档案已经启用了该 bundle 并添加了社区索引源）。

## 5. 私有或团队分发：自建索引

如果不想公开提交社区目录，也可以自己托管一个 `index.json`（格式 1）以及图标目录，放在任意 HTTPS 静态主机上。用户打开 **插件 → Discover → 添加索引源** 并填入该 URL 即可。索引格式、版本来源和生成器见 DSH 官方文档：

- <https://deepseek-harness.github.io/deepseek-harness/guide/plugin-market.md>
- 社区投稿指南：<https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md>
