# クロスポスト先の調査（2026-12-20）

Mass Driver はブラウザだけで動くアプリ（サーバーなし、鍵やセッションは端末の中）。それを崩さずに投稿できるかで分けた。

## ActivityPub（Mastodon API）— 対応した

- Mastodon と同じ API を持つサーバー（Mastodon・Pleroma・Akkoma・GoToSocial など）に投稿できる
- サーバーの API と OAuth のトークン発行はブラウザからの呼び出しを許しているので、サーバーなしで完結する
- 初回ログイン時にそのサーバーへアプリを自動登録（`/api/v1/apps`）→ サーバーのログイン画面 → PKCE でトークン取得
- 文字数・1 投稿の画像枚数・画像サイズはサーバーの `/api/v2/instance` の値に合わせる。長文と 5 枚目以降の画像はスレッドで続ける
- 公開範囲は指定せず、サーバー側のアカウント設定にある既定の公開範囲に従う
- Misskey は API が別物（MiAuth）なので、やるなら別途

## X — サーバーと開発者登録とお金が要る

- 投稿には X の開発者アカウントとアプリ登録、OAuth 2.0（PKCE）のユーザートークン（`tweet.write`、画像は `media.write`）が要る
- 2026 年は従量課金。投稿 1 件 $0.015、URL 付きは $0.20（2026-11-22 時点の情報）。一般向けの無料枠はなく、前払いのクレジットが要る
- X の API はブラウザから直接呼ぶ前提になっていない（CORS の案内がない）ので、トークンの交換と投稿の中継に小さなサーバー（Vercel の関数など）が要る
- 必要なもの: X の開発者アカウント、クレジットの購入、クライアント ID の設定、中継用のサーバー関数

## Instagram ストーリー — できるが条件が多い

- API で投稿できるのはビジネス / クリエイターアカウントだけ（個人アカウントは不可）
- Meta のアプリ登録が要る。自分のアカウントだけならアプリのロールで足りる（他人のアカウントにも出すなら App Review とビジネス認証）
- 画像はリクエストに載せられず、Instagram が取りに来る公開 URL が要る → 画像の一時置き場（ストレージ）とサーバーが要る
- ストーリーは JPEG（8MB まで）、キャプションなし
- トークンの交換やアプリシークレットはブラウザに置けないので、サーバーが要る

## まとめ

| 投稿先 | ブラウザだけで | 必要なもの |
|---|---|---|
| ActivityPub（Mastodon API） | できる | 各自のアカウントだけ |
| X | できない | 開発者アカウント・従量課金・中継サーバー |
| Instagram ストーリー | できない | ビジネス / クリエイターアカウント・Meta アプリ・画像置き場とサーバー |

## 出典

- X API の料金: https://social-sdk.dev/guides/x-api-pricing
- X の OAuth 2.0: https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code
- Instagram API: https://www.postzen.dev/blog/instagram-api-integration-guide
