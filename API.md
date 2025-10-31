# API仕様書

## 概要

サイトマップビジュアライザーのRESTful API仕様です。

## ベースURL

開発環境: `http://localhost:3000`  
本番環境: （デプロイ先URL）

## エンドポイント

### 1. クロールジョブ作成

**POST** `/api/crawl`

クロールジョブを作成し、非同期で開始します。

#### リクエストボディ

```json
{
  "url": "string (required)",
  "maxPages": "number (optional, default: 1000)",
  "maxDepth": "number (optional, default: 10)",
  "delayMs": "number (optional, default: 250)",
  "concurrency": "number (optional, default: 4)",
  "includeSubdomains": "boolean (optional, default: false)",
  "excludePatterns": "string[] (optional, default: [])",
  "headlessBudgetPercent": "number (optional, default: 10)"
}
```

#### レスポンス

**200 OK**
```json
{
  "jobId": "string"
}
```

**400 Bad Request**
```json
{
  "error": "string"
}
```

**500 Internal Server Error**
```json
{
  "error": "string"
}
```

#### エラーコード

- `url is required`: URLが指定されていない
- `Invalid URL: <reason>`: URLが無効（例: ローカルホスト、無効なスキーム）

---

### 2. 進捗取得

**GET** `/api/progress?jobId={jobId}`

ジョブの進捗情報を取得します。

#### クエリパラメータ

- `jobId` (required): ジョブID

#### レスポンス

**200 OK**
```json
{
  "status": "queued | running | completed | failed | stopped",
  "progress": {
    "visited": "number",
    "queued": "number",
    "errors": "number",
    "currentUrl": "string (optional)"
  },
  "result": {
    "root": "string",
    "pageCount": "number",
    "errorCount": "number"
  } | undefined,
  "error": "string | undefined"
}
```

**400 Bad Request**
```json
{
  "error": "jobId is required"
}
```

**404 Not Found**
```json
{
  "error": "Job not found"
}
```

---

### 3. 進捗ストリーム（Server-Sent Events）

**GET** `/api/progress/stream?jobId={jobId}`

Server-Sent Eventsでリアルタイムに進捗情報を配信します。

#### クエリパラメータ

- `jobId` (required): ジョブID

#### レスポンス

**200 OK** (text/event-stream)

```
data: {"status":"running","progress":{"visited":10,"queued":50,"errors":0}}

data: {"status":"running","progress":{"visited":20,"queued":40,"errors":1}}

data: {"status":"completed","progress":{"visited":100,"queued":0,"errors":2},"result":{"root":"https://example.com","pageCount":100,"errorCount":2}}
```

#### イベント

- `message`: 進捗更新（1秒ごと）
- `error`: 接続エラー

---

### 4. 結果取得・エクスポート

**GET** `/api/result?jobId={jobId}&format={format}`

ジョブの結果を指定形式でエクスポートします。

#### クエリパラメータ

- `jobId` (required): ジョブID
- `format` (required): エクスポート形式
  - `json`: JSON形式
  - `csv`: CSV形式
  - `mermaid`: Mermaid mindmap形式
  - `dot`: Graphviz DOT形式
  - `xml`: XMLサイトマップ形式

#### レスポンス

**200 OK**

Content-Typeとファイル形式に応じたバイナリ/テキストデータ

**400 Bad Request**
```json
{
  "error": "jobId is required | Invalid format | Job not completed yet"
}
```

**404 Not Found**
```json
{
  "error": "Job not found"
}
```

#### ファイル形式

- JSON: `application/json`, `sitemap.json`
- CSV: `text/csv`, `sitemap.csv`
- Mermaid: `text/plain`, `sitemap.mmd`
- DOT: `text/plain`, `sitemap.dot`
- XML: `application/xml`, `sitemap.xml`

---

### 5. ジョブ停止

**POST** `/api/stop`

実行中のジョブを停止します。

#### リクエストボディ

```json
{
  "jobId": "string (required)"
}
```

#### レスポンス

**200 OK**
```json
{
  "success": true
}
```

**400 Bad Request**
```json
{
  "error": "jobId is required"
}
```

**404 Not Found**
```json
{
  "error": "Job not found"
}
```

---

## ジョブ状態

- `queued`: キューに追加済み（実行前）
- `running`: 実行中
- `completed`: 完了
- `failed`: 失敗
- `stopped`: 停止

## エクスポート形式の詳細

### JSON

```json
{
  "root": "https://example.com",
  "pages": [
    {
      "url": "https://example.com/page",
      "title": "Page Title",
      "status": 200,
      "depth": 1,
      "parent": "https://example.com",
      "children": ["https://example.com/page/sub"],
      "error": null
    }
  ],
  "edges": {
    "https://example.com": ["https://example.com/page"],
    "https://example.com/page": ["https://example.com/page/sub"]
  },
  "errors": [
    {
      "url": "https://example.com/error",
      "error": "HTTP 404"
    }
  ]
}
```

### CSV

```csv
URL,Title,Status,Depth,Error
https://example.com,Home,200,0,
https://example.com/page,Page Title,200,1,
```

### Mermaid (mindmap)

```mermaid
mindmap
  (https://example.com)
    - https://example.com/page
      - https://example.com/page/sub
```

### Graphviz DOT

```dot
digraph SiteMap {
  rankdir=TB;
  node [shape=box];
  "https://example.com" [label="Home\nhttps://example.com"];
  "https://example.com/page" [label="Page Title\nhttps://example.com/page"];
  "https://example.com" -> "https://example.com/page";
}
```

### XMLサイトマップ

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://example.com</loc>
    <title>Home</title>
  </url>
  <url>
    <loc>https://example.com/page</loc>
    <title>Page Title</title>
  </url>
</urlset>
```

---

## レート制限

現在、レート制限は実装されていません。本番環境では適切なレート制限を設定することを推奨します。

## 認証

現在、認証は実装されていません。本番環境では適切な認証・認可を実装することを推奨します。

## エラーハンドリング

すべてのエラーは以下の形式で返されます：

```json
{
  "error": "エラーメッセージ"
}
```

HTTPステータスコード:
- `400`: リクエストが不正
- `404`: リソースが見つからない
- `500`: サーバー内部エラー

## 注意事項

- ジョブは1時間後に自動削除されます
- 同じジョブIDで複数回結果を取得できますが、ジョブ削除後は取得できません
- 進捗ストリームはジョブ完了後に自動的にクローズされます

