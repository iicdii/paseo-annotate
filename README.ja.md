[English](README.md) | [한국어](README.ko.md) | [日本語](README.ja.md) | [简体中文](README.zh-CN.md)

# Annotate for Paseo

[![npm](https://img.shields.io/npm/v/paseo-annotate?label=npm&color=blue)](https://www.npmjs.com/package/paseo-annotate)
[![paseo plugin](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fplugins.paseo.sh%2Fplugins%2Fiicdii%2Fannotate.json&query=%24.artifact.version&prefix=v&label=paseo%20plugin&color=blue&cacheSeconds=3600)](https://paseo.sh/plugins/iicdii/annotate)
[![ci](https://img.shields.io/github/actions/workflow/status/iicdii/paseo-annotate/ci.yml?branch=main&label=ci)](https://github.com/iicdii/paseo-annotate/actions/workflows/ci.yml)
[![license](https://img.shields.io/npm/l/paseo-annotate?label=license&color=blue)](LICENSE)

エージェントの返信から複数の箇所を引用しても、入力欄には自分のメッセージだけを書けます。文章を選んで **チャットに追加** を押し、必要に応じてコメントを入力すると、入力欄の上にチップが付きます。原文にはハイライトと対応する番号のバッジが表示されます。

機能、エージェントに届く内容、保存されるデータについては [OVERVIEW.ja.md](OVERVIEW.ja.md) をご覧ください。

<table>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/ja-1-select.png" alt="返信の選択範囲に表示された「チャットに追加」バー" width="100%" />
      <br />
      <sub>1. 文章を選んで「チャットに追加」を押す</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ja-2-comment.png" alt="選択した文章の下でコメントを入力中のカード" width="100%" />
      <br />
      <sub>2. 必要に応じてコメントを添える</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ja-3-chips.png" alt="ハイライト 2 か所と番号バッジ、入力欄の上のチップと「注釈 2」" width="100%" />
      <br />
      <sub>3. ハイライト、バッジ、チップを確認する</sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="assets/screenshots/ja-4-preview.png" alt="注釈 1 の上に引用の全文とコメントを表示したプレビュー" width="100%" />
      <br />
      <sub>4. チップにポインターを合わせて全文とコメントを読む</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ja-5-edit.png" alt="バッジ 2 の上に開いた編集欄と削除・保存ボタン、折りたたまれた添付一覧と「注釈 3」" width="100%" />
      <br />
      <sub>5. バッジをクリックしてその場で編集または削除する</sub>
    </td>
    <td align="center" width="33%">
      <img src="assets/screenshots/ja-6-list.png" alt="「注釈 3」の一覧に並ぶ 3 件の引用、コメント、原文への移動ボタンと削除ボタン" width="100%" />
      <br />
      <sub>6. 「注釈 N」を開いて一覧から確認、編集、原文への移動を行う</sub>
    </td>
  </tr>
</table>

## インストール

Paseo 0.22.0 以降が必要です。**Settings → Plugins** でプラグインを有効にし、Paseo のプラグインレジストリからインストールします。

```bash
paseo plugin add iicdii/annotate
```

npm から直接インストールすることもできます。

```bash
paseo plugin install npm:paseo-annotate
```

## ショートカット

Electron デスクトップ版とウェブ版で使えます。Mod は macOS では Cmd、それ以外では Ctrl です。選択時のキーは Settings → Shortcuts で変更できます。

| 場所 | キー | 操作 |
| --------------------- | ------------------------- | ----------------------------- |
| 返信の文章を選択中 | Mod+Shift+L | コメントカードを開く |
| 返信の文章を選択中 | Mod+Alt+L | コメントなしですぐに引用する |
| コメント欄 | Enter | チップを追加する、または編集内容を保存する |
| コメント欄 | Shift+Enter | 改行する |
| バッジの編集欄 | Cmd+Backspace / Ctrl+Backspace | 注釈を削除する |
| コメント欄 | Esc | キャンセルする |

## 仕組み

- チップはプラグインが登録した添付ソースの項目です。入力欄の API（`client.composers({ agentId })`、`addAttachment`）で追加します。入力欄が管理するため、X で外すことができ、送信時にすべて消えます。
- 入力欄のチップや現在のセッションで送信したメッセージの引用カードにポインターを合わせると、引用の全文とコメントが表示されます。プレビュー内にポインターを移して長い引用をスクロールしたり、コピーしたりできます。
- 番号付きのチップや送信済みの引用カードをクリックすると、原文までスクロールし、該当箇所を一瞬強調します。仮想化リストで返信が表示対象から外れていても移動できます。入力欄や送信済みメッセージの添付一覧を展開したときも、プレビューと原文への移動が使えます。
- 返信の番号バッジをクリックすると小さな編集欄が開きます。コメントの追加、変更、消去や注釈の削除ができます。削除直後の通知で **元に戻す** を押すと、コメントとチップの並び順も復元されます。
- 入力欄の上の **注釈 N** を開くと、番号付きの引用と検索からの引用（¶）が添付順に並びます。番号付きのコメントを編集したり、原文に移動したりできます。一覧での最後の削除は 5 秒以内なら元に戻せます。選択、ハイライト、原文への移動、ショートカットは Electron デスクトップ版とウェブ版で使えます。モバイル版と実験的な GPUI デスクトップ版では検索と一覧のみ使えます。
- 短い文章や同じ返信に複数回出てくる文章には、エージェントに送るテキストにだけ直近の見出しと短い前後の文脈を添えます。チップを短く保ちながら、引用箇所を特定できます。
- ハイライトには CSS Custom Highlight API を使い、バッジは専用のオーバーレイに描画します。チャットの DOM は変更しません。仮想化リストで返信が再描画されると、本文と文脈から該当箇所を探し直します。
- 選択バーとコメント欄は Paseo のマークアップを読み取ります。セレクターはすべて [`client/dom/host.ts`](client/dom/host.ts) にまとめています。
- 複数のホストに接続すると、ホストごとにプラグインのインスタンスが動作します。`globalThis` を通じて選択バーとハイライトを共有し、それぞれが自分のホストのチャットを担当します。

## 開発

```bash
pnpm install
pnpm typecheck
pnpm test
paseo plugin install "$PWD"   # 初回のみ
paseo plugin reload annotate
```

## ライセンス

MIT
