# 開発・テスト方針

## 基本方針

このアプリでは、Shopify アプリの王道に寄せて以下の 2 層で検証します。

1. ローカル静的検証
2. 開発ストアでの埋め込みアプリ検証

補足:

- 過去実験の route / schema / billing scaffolding は撤去済みです
- 本ドキュメントは BridgePoint の検証方針です

## 1. ローカル静的検証

```bash
npm install
npm run setup
npm run check
```

`npm run check` はローカル・pre-push・GitHub CI で共有する正本の品質ゲートです。
`npm test` と `npm run verify` も互換性のため同じゲートを実行します。
以下をまとめて検査します。

- unit test とカバレッジ検査
- lint
- typecheck
- build

現在のカバレッジ対象は、副作用のない純粋関数によるドメインロジックです。

- `app/lib/billing.ts`
- `app/lib/store-credit.ts`

Statements / Branches / Functions / Lines の全指標に 100% のしきい値を設定しています。
対象ファイルのロジックを追加・変更した際に 1 指標でも 100% を下回ると
`npm run check` は失敗します。HTML レポートを確認する場合は
`npm run test:coverage` の後に `coverage/index.html` を開きます。

この 100% はリポジトリ全体ではなく、上記の unit test 対象に対する値です。
Shopify API・DB を扱う `*.server.ts`、route の loader / action、React UI、
UI extension は、今後 integration test / component test として測定対象を広げます。

### `npm run setup` が失敗する場合

このローカル環境では Prisma の `migrate deploy` が `Schema engine error` になることがありました。
その場合だけ、初回セットアップ用のフォールバックとして以下を使います。

```bash
npm run setup:local
```

これは SQLite にローカル開発用テーブルを作り、既存 `dev.sqlite` に不足カラムがあれば追記するための暫定手段です。
標準ルートは引き続き `npm run setup` です。

## 2. 開発ストアでの王道検証

```bash
npm run config:link
npm run dev:bridge
npm run preview:info
```

`npm run dev` は `bridgepoint` app configuration を明示して Shopify 公式 CLI の `shopify app dev` を起動します。
`npm run dev:bridge` も同じ BridgePoint 設定を使います。

`npm run preview:info` は次を表示します。

- 固定で使う Shopify 管理画面の preview URL
- 現在の `trycloudflare` URL
- tunnel の名前解決状態

注意:

- ブックマークするのは `trycloudflare.com` ではなく、Shopify 管理画面の preview URL にする
- `trycloudflare` は再起動ごとに変わる
- 読み込みが止まるときは、ハードリロード、その次に Dev Console の `開発プレビューをクリーンアップ`

### 確認する項目

- 埋め込みアプリとして開くか
- Shopify 認証が通るか
- アプリナビゲーションが表示されるか
- App Home が表示崩れせず遷移できるか
- customer details block が表示されるか
- customer details action から手動付与できるか
- Store Credit 残高が反映されるか
- checkout で利用可能な残高として扱われるか

## 3. Store Credit 検証

- `storeCreditAccountCredit` が成功するか
- `expiresAt` 付き credit transaction が生成されるか
- expiration transaction が履歴上で確認できるか
- 顧客別の balance と recent transactions が取得できるか

## 4. 自動付与 / billing 検証

- `Order paid` 起点の自動付与が 1 回だけ走るか
- 顧客未紐付け注文が除外されるか
- 二重付与防止マーカーが効くか
- usage record が超過時だけ積まれるか
- billing 画面の契約状態と usage 実績が Shopify 側と一致するか

`Send HTTP request` は Plus / Advanced / Grow の制約があるため、v1 では極力 `Send Admin API request` を優先します。

## 参考

- Shopify CLI for apps: https://shopify.dev/docs/apps/build/cli-for-apps
- App structure: https://shopify.dev/docs/apps/build/cli-for-apps/app-structure
- Store Credit: https://help.shopify.com/en/manual/customers/store-credit
- Shopify Flow: https://help.shopify.com/en/manual/shopify-flow
- Send Admin API request: https://help.shopify.com/en/manual/shopify-flow/reference/actions/send-admin-api-request
