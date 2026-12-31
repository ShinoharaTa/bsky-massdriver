# Mass Driver

Bluesky / Nostr / ActivityPub に対応した、投稿専用のクイックポストツール。  
複数アカウントへの同時投稿、画像添付、ハッシュタグ補助、通知確認、投稿管理を備えた PWA クライアントです。

## 主な機能

- **複数アカウント同時投稿** — Bluesky / Nostr / ActivityPub（Mastodon 互換サーバー）のアカウントから投稿先を選んでまとめてポスト
- **画像添付** — JPEG / PNG / WebP を最大 20 枚。Bluesky は 1 投稿 10 枚まで（5 枚以上はギャラリー表示）、ActivityPub はサーバーの上限（通常 4 枚）ごとにスレッド分割。投稿先ごとに端末で縮小・圧縮し、位置情報などのメタデータは送信前に削除。カメラ撮影からの直接添付も可
- **Nostr の画像** — NIP-96 対応メディアサーバーへアップロードし、NIP-92 の imeta タグを付与
- **ActivityPub の公開範囲** — サーバー側のアカウント設定にある既定の公開範囲に従う
- **リンクカード / 引用** — 本文の URL から Bluesky のリンクカードを自動で作成。bsky.app の投稿 URL は引用投稿に
- **スレッド** — 300 字を超えたら自動でスレッドに分割。`---` だけの行で区切りも指定できる
- **画像の貼り付け** — スクショなどを本文に貼る、またはドラッグ＆ドロップで添付
- **Bluesky と同じ文字数カウント** — 絵文字も 1 文字として数え、残り文字数をリングで表示
- **ハッシュタグ補助** — 過去に使ったタグをワンタップで挿入
- **定型文・タグ・下書き** — よく使う定型文とハッシュタグ履歴をシートから呼び出し。書きかけは下書きに退避して後で戻せる
- **キーボード操作** — Ctrl / ⌘ + Enter で投稿、Alt + 1〜9 で投稿先を切り替え
- **通知一覧** — 全アカウントの通知をまとめて確認、種類別フィルタ付き
- **投稿管理** — 自分のポストを一覧表示・削除
- **投稿結果** — アカウントごとに投稿を開くリンク、失敗した投稿先だけ再送。途中まで投稿済みのスレッドは続きから再開
- **ダークモード** — 端末の設定に合わせて自動で切り替え
- **PWA / Share Target** — インストールして OS の共有メニューから直接投稿
- **URL クエリ共有** — `?intent=` パラメータでブログ等のシェアボタンに組み込み可能

## 必要なもの

- Bluesky / Nostr / ActivityPub（Mastodon 互換サーバー）のいずれかのアカウント
- Bluesky の場合は[アプリパスワード](https://bsky.app/settings/app-passwords)（通常のパスワードではなく、設定画面で発行する専用パスワード）

> セッション情報はブラウザの `localStorage` に保存されます。サーバーには送信されません。

### データの保存と運用ルール

- **セッション**: Bluesky の AT Protocol セッションがブラウザの `localStorage` に保存されます。ブラウザのデータを消去するとログアウトされます。
- **セッション期限切れ**: セッションが無効になったアカウントは自動で削除され、再ログインが必要です。
- **アカウント登録**: 最大 10 アカウントまで登録できます。
- **投稿の部分失敗**: 複数アカウントへの同時投稿で一部が失敗した場合、成功したアカウントの投稿はそのまま残り、失敗したアカウントとエラー理由が結果パネルに表示されます。
- **テンプレート / ハッシュタグ履歴**: いずれも `localStorage` に保存されます。

## 開発

### 前提

- Node.js >= 22.12.0（`.nvmrc` に `22` を指定済み）

### セットアップ

```bash
npm install
```

### 開発サーバー

```bash
npm run dev
```

`http://localhost:5173` で起動します（`--host 0.0.0.0` 付き）。

### 主なスクリプト

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー起動 |
| `npm run build` | プロダクションビルド |
| `npm run preview` | ビルド結果のプレビュー |
| `npm run check` | SvelteKit 型チェック |
| `npm run lint` | ESLint |
| `npm run mock:dev` | モック HTML を開いて UI 検討 |

### 技術スタック

- [SvelteKit](https://kit.svelte.dev/) (Svelte 5)
- [Tailwind CSS](https://tailwindcss.com/) v4
- [@atproto/api](https://github.com/bluesky-social/atproto) — AT Protocol クライアント
- [vite-pwa/sveltekit](https://vite-pwa-org.netlify.app/frameworks/sveltekit.html) — PWA + Share Target

## PWA としてインストール

ブラウザのメニューから「ホーム画面に追加」または「アプリをインストール」を選択すると、  
OS の共有メニューに Mass Driver が表示され、他アプリから直接テキストや URL を送れます。

iOS Safari では Share Target 非対応のため、`?intent=` URL クエリをフォールバックとして利用してください。

## ライセンス

[THE SUSHI-WARE LICENSE](LISENCE.md)
