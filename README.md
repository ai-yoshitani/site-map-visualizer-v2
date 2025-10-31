# サイトマップビジュアライザー

Webサイトのサイトマップをクロールし、インタラクティブなツリー構造で可視化するツールです。

## 機能

- **自動クロール**: 指定したURLから同一オリジン内のページを自動的にクロール（最大1000ページ）
- **ツリー表示**: インタラクティブなツリー構造でページ階層を表示（折りたたみ/展開、検索対応）
- **進捗表示**: リアルタイムでクロール進捗を表示（Server-Sent Events使用）
- **エクスポート**: 複数の形式でエクスポート可能
  - JSON
  - CSV
  - Mermaid（mindmap形式）
  - Graphviz DOT
  - XMLサイトマップ
- **robots.txt尊重**: robots.txtを自動的に取得・解析し、Disallowパスを除外
- **サイトマップXML統合**: /sitemap.xmlを自動的に発見し、初期キューに追加

## 技術スタック

- **フレームワーク**: Next.js 14（App Router）
- **言語**: TypeScript
- **HTTPクライアント**: Fetch API（undici）
- **HTML解析**: Cheerio
- **キュー管理**: メモリベース（MVP）

## 要件

- Node.js 20以上
- npm または yarn

## セットアップ

### 開発環境

```bash
# 依存関係インストール
npm install

# 開発サーバー起動
npm run dev
```

ブラウザで http://localhost:3000 を開いてください。

### Docker

```bash
# ビルド & 起動
docker-compose up --build

# または Dockerfile を直接使用
docker build -t site-map-visualizer .
docker run -p 3000:3000 site-map-visualizer
```

## 使用方法

1. **URL入力**: クロールを開始するルートURLを入力
2. **オプション設定**:
   - 最大ページ数（デフォルト: 1000）
   - 最大深度（デフォルト: 10）
   - サブドメインを含む（デフォルト: OFF）
   - 除外パターン（カンマ区切り、例: `/wp-admin,/admin`）
3. **開始**: 「開始」ボタンをクリック
4. **進捗確認**: リアルタイムで進捗バーと現在処理中のURLを確認
5. **結果表示**: ツリー構造でページ階層を確認
6. **エクスポート**: 必要な形式でエクスポート

## API仕様

### POST /api/crawl

クロールジョブを作成・開始

**リクエスト**:
```json
{
  "url": "https://example.com",
  "maxPages": 1000,
  "maxDepth": 10,
  "delayMs": 250,
  "concurrency": 4,
  "includeSubdomains": false,
  "excludePatterns": ["/wp-admin", "/admin"],
  "headlessBudgetPercent": 10
}
```

**レスポンス**:
```json
{
  "jobId": "job_1234567890_abc123"
}
```

### GET /api/progress?jobId=xxx

進捗情報を取得

**レスポンス**:
```json
{
  "status": "running",
  "progress": {
    "visited": 100,
    "queued": 50,
    "errors": 2,
    "currentUrl": "https://example.com/page"
  }
}
```

### GET /api/progress/stream?jobId=xxx

Server-Sent Eventsで進捗をリアルタイム配信

### GET /api/result?jobId=xxx&format=json|csv|mermaid|dot|xml

結果を指定形式でエクスポート

### POST /api/stop

ジョブを停止

**リクエスト**:
```json
{
  "jobId": "job_1234567890_abc123"
}
```

## クロール仕様

### 基本動作

- **同一オリジン限定**: デフォルトでは同一オリジン内のみクロール（サブドメインは除外）
- **BFS優先**: 幅優先探索でページをクロール
- **重複排除**: URL正規化により重複を排除
  - スキーム/ホスト小文字化
  - 末尾スラッシュ除去（ルートは除く）
  - ハッシュ（#）除去
  - UTM等のトラッキングクエリ除去（utm_source, utm_medium, utm_campaign, utm_term, utm_content, gclid, fbclid）

### robots.txt

- `/robots.txt`を自動的に取得・解析
- `User-agent: *`の`Disallow`パスを除外
- 取得失敗時は安全側で制限を弱めず、すべて許可

### 除外ルール（デフォルト）

以下のパスはデフォルトで除外されます：

- `/wp-admin`
- `/wp-json`
- `/admin`
- `/tag/`
- `/category/`
- `/feed`
- `/search?`
- `/login`
- `/logout`

また、バイナリファイル（画像、PDF、ZIP等）も自動的に除外されます。

### ポリテネス

- **同時接続数**: デフォルト4（`concurrency`で調整可能）
- **ディレイ**: デフォルト250ms（`delayMs`で調整可能）
- **タイムアウト**: 接続10秒、全体60秒
- **再試行**: 最大2回、429/503の場合は指数バックオフ

### サイトマップXML

- `/sitemap.xml`を自動的に発見し、URLを初期キューに追加
- BFSと統合され、重複排除される

## セキュリティ

### SSRF対策

- URLバリデーションにより、ループバック・プライベートIPを拒否
- 許可スキームは`http://`と`https://`のみ

### CORS対策

- APIエンドポイントはサーバー側で実行
- ブラウザから直接他ドメインへのリクエストは行わない
- ミドルウェアでCORSヘッダーを設定

## 制限事項

- **最大ページ数**: 1000ページ（設定可能）
- **最大深度**: 10階層（設定可能）
- **メモリ管理**: ジョブは1時間後に自動削除
- **ヘッドレス**: 現在は未実装（静的HTMLのみ対応）

## テスト

```bash
# ユニットテスト実行（実装予定）
npm test
```

## ライセンス

MIT

## 既知の課題

- ヘッドレスブラウザ（Playwright）によるJS必須ページのクロールは未実装
- 大規模サイト（1000ページ超）ではメモリ使用量に注意が必要
- サイトマップインデックスのネスト構造には1階層まで対応

## サポート

問題や機能要望はGitHubのIssuesで報告してください。

