[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

# Annotate for Paseo

[![npm](https://img.shields.io/npm/v/paseo-annotate?label=npm&color=blue)](https://www.npmjs.com/package/paseo-annotate)
[![paseo plugin](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fplugins.paseo.sh%2Fplugins%2Fiicdii%2Fannotate.json&query=%24.artifact.version&prefix=v&label=paseo%20plugin&color=blue&cacheSeconds=3600)](https://paseo.sh/plugins/iicdii/annotate)
[![ci](https://img.shields.io/github/actions/workflow/status/iicdii/paseo-annotate/ci.yml?branch=main&label=ci)](https://github.com/iicdii/paseo-annotate/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/paseo-annotate?label=license&color=blue)](LICENSE)

你可以引用智能体回复中的多处文字，输入框仍留给自己的消息。选中文字，点击 **添加到聊天**，按需填写评论，引用就会以卡片形式出现在输入框上方。原文会高亮显示，并带有与卡片对应的编号徽标。

功能、智能体收到的内容和数据保留方式详见 [OVERVIEW.zh-CN.md](OVERVIEW.zh-CN.md)。

<table>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/zh-CN-1-select.png" alt="智能体回复中选中的文字和“添加到聊天”工具栏" width="100%" />
      <br />
      <sub>1. 选中文字并点击“添加到聊天”</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/zh-CN-2-comment.png" alt="在选段下方打开的卡片里输入评论" width="100%" />
      <br />
      <sub>2. 按需添加评论</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/zh-CN-3-chips.png" alt="两处高亮文字、编号 1 和 2、对应的紧凑卡片和输入框上方的“批注 2”" width="100%" />
      <br />
      <sub>3. 查看高亮、徽标和卡片</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/zh-CN-4-preview.png" alt="批注 1 上方的预览卡片显示完整原文和评论" width="100%" />
      <br />
      <sub>4. 悬停在卡片上预览全文和评论</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/zh-CN-5-edit.png" alt="徽标 2 上方的编辑框、删除和保存按钮、折叠的附件摘要及“批注 3”" width="100%" />
      <br />
      <sub>5. 点击徽标直接编辑或删除</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/zh-CN-6-list.png" alt="“批注 3”弹窗中的三条引用、评论、跳转和删除按钮" width="100%" />
      <br />
      <sub>6. 打开“批注 N”，在列表中查看、编辑或跳转</sub>
    </td>
  </tr>
</table>

## 安装

需要 Paseo 0.22.0 或更高版本。先在 **Settings → Plugins** 中启用插件，再从 Paseo 插件注册表安装。

```bash
paseo plugin add iicdii/annotate
```

也可以直接从 npm 安装。

```bash
paseo plugin install npm:paseo-annotate
```

## 快捷键

以下快捷键适用于 Electron 桌面版和网页版。Mod 在 macOS 上指 Cmd，在其他系统上指 Ctrl。可在 Settings → Shortcuts 中更改选中文字时使用的快捷键。

| 位置 | 按键 | 操作 |
| --------------------- | ------------------------- | ----------------------------- |
| 选中回复文字时 | Mod+Shift+L | 打开评论卡片 |
| 选中回复文字时 | Mod+Alt+L | 直接引用，不添加评论 |
| 评论框 | Enter | 添加卡片或保存修改 |
| 评论框 | Shift+Enter | 换行 |
| 徽标编辑框 | Cmd+Backspace / Ctrl+Backspace | 删除批注 |
| 评论框 | Esc | 取消 |

## 工作原理

- 卡片是插件注册的附件来源所提供的附件，通过输入框 API（`client.composers({ agentId })`、`addAttachment`）添加。卡片由输入框管理，可点击 X 移除，发送后自动清空。
- 将鼠标悬停在输入框中的卡片或本次会话已发送消息中的引用卡片上，即可预览完整原文和评论。将鼠标移入预览卡片可滚动查看或复制较长的引用。
- 点击带编号的卡片或已发送的引用卡片，聊天会滚动到原文并短暂加深高亮，即使虚拟列表已卸载该回复也能跳转。展开输入框或已发送消息中的附件列表后，也可以预览和跳转。
- 点击回复中的编号徽标即可打开小型编辑框，添加、修改、清空评论或直接删除批注。点击删除提示中的 **撤销**，还可恢复评论和卡片原来的位置。
- 打开输入框上方的 **批注 N**，按添加顺序查看带编号的引用和搜索引用（¶）。可以编辑带编号的评论或跳转到原文。列表中最后一次删除可在 5 秒内撤销。文字选择、高亮、跳转和快捷键适用于 Electron 桌面版和网页版。移动版和实验性 GPUI 桌面版仅支持搜索和列表。
- 如果引用较短或在同一回复中多次出现，插件仅在发送给智能体的文字中附上最近的标题和简短上下文，方便智能体定位，同时保持卡片简洁。
- 高亮使用 CSS Custom Highlight API，徽标显示在独立的叠加层中，因此无需修改聊天的 DOM。虚拟列表重新渲染回复时，插件根据文字和上下文重新定位引用。
- 选择工具栏和评论框会读取 Paseo 的界面标记。所有选择器都集中在 [`client/dom/host.ts`](client/dom/host.ts)。
- 连接多个主机时，每个主机各运行一个插件实例。它们通过 `globalThis` 共用一条选择工具栏和一组高亮，各自处理所属主机的聊天。

## 开发

```bash
pnpm install
pnpm typecheck
pnpm test
paseo plugin install "$PWD"   # 仅首次安装
paseo plugin reload annotate
```

## 许可证

MIT
