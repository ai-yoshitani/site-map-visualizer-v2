'use client';

import { useState, useEffect, useRef } from 'react';
import TreeView from '@/components/TreeView';

type CrawlProgress = {
  visited: number;
  queued: number;
  errors: number;
  currentUrl?: string;
};

type CrawlResult = {
  root: string;
  pages: Array<{
    url: string;
    title?: string;
    status: number;
    depth: number;
    children: string[];
    error?: string;
  }>;
  edges: Record<string, string[]>;
  errors: { url: string; error: string }[];
};

export default function Page() {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [progress, setProgress] = useState<CrawlProgress | null>(null);
  const [result, setResult] = useState<CrawlResult | null>(null);
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<string>('idle');
  
  // オプション設定
  const [maxPages, setMaxPages] = useState(1000);
  const [maxDepth, setMaxDepth] = useState(10);
  const [includeSubdomains, setIncludeSubdomains] = useState(false);
  const [excludePatterns, setExcludePatterns] = useState('/wp-admin,/wp-json,/admin,/tag/,/category/,/feed,/search?');
  
  const pollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
      }
    };
  }, []);

  async function startCrawl() {
    setLoading(true);
    setMessage('');
    setResult(null);
    setProgress(null);
    setStatus('starting');
    
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }

    try {
      const excludeList = excludePatterns.split(',').map(s => s.trim()).filter(Boolean);
      
      const res = await fetch('/api/crawl', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          url,
          maxPages,
          maxDepth,
          delayMs: 250,
          concurrency: 4,
          includeSubdomains,
          excludePatterns: excludeList,
          headlessBudgetPercent: 10,
        }),
      });

      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.error || 'Failed to start crawl');
      }

      const data = await res.json();
      const newJobId = data.jobId;
      setJobId(newJobId);

      // ポーリングで進捗取得
      let consecutive404Count = 0;
      const maxConsecutive404 = 10; // 404が10回連続で続いた場合のみエラー
      let lastSuccessTime = Date.now();
      
      const pollProgress = async () => {
        try {
          const progressRes = await fetch(`/api/progress?jobId=${newJobId}`);
          
          // 404エラーは一時的な可能性があるので、リトライを続ける
          if (progressRes.status === 404) {
            consecutive404Count++;
            
            // 404が10回連続で続き、かつ最後の成功から5秒以上経過した場合のみエラー表示
            if (consecutive404Count >= maxConsecutive404 && (Date.now() - lastSuccessTime) > 5000) {
              // デバッグ情報も取得してみる
              fetch(`/api/progress?jobId=${newJobId}`)
                .then(res => res.json())
                .then(debugData => {
                  const debugInfo = debugData.debug ? `\nデバッグ情報: ${JSON.stringify(debugData.debug)}` : '';
                  setMessage(`ジョブが見つかりません (${newJobId})。ジョブが削除されたか、まだ作成されていません。${debugInfo}`);
                })
                .catch(() => {
                  setMessage(`ジョブが見つかりません (${newJobId})。ジョブが削除されたか、まだ作成されていません。`);
                });
              if (pollIntervalRef.current) {
                clearInterval(pollIntervalRef.current);
                pollIntervalRef.current = null;
              }
              setLoading(false);
              return;
            }
            // 404の場合は次のポーリングまで待機（処理を続行）
            return;
          }
          
          if (!progressRes.ok) {
            // 404以外のエラーは連続カウントを増やす
            consecutive404Count++;
            if (consecutive404Count >= maxConsecutive404) {
              throw new Error(`HTTP ${progressRes.status}`);
            }
            return;
          }
          
          // 成功した場合は連続404カウントをリセット
          consecutive404Count = 0;
          lastSuccessTime = Date.now();
          
          const progressData = await progressRes.json();
          setStatus(progressData.status);
          setProgress(progressData.progress);

          // キューが0で訪問済みがある場合、完了とみなす（サーバー側の状態更新が遅延している可能性）
          const isEffectivelyComplete = progressData.status === 'completed' || 
            (progressData.progress && progressData.progress.visited > 0 && progressData.progress.queued === 0 && progressData.status === 'running');

          if (progressData.status === 'completed' || isEffectivelyComplete) {
            // 完了状態を検知
            console.log(`[pollProgress] Job completed or effectively complete: status=${progressData.status}, visited=${progressData.progress?.visited}, queued=${progressData.progress?.queued}`);
            
            if (pollIntervalRef.current) {
              clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            
            // 完了状態を強制的に設定
            setStatus('completed');
            
            try {
              const resultRes = await fetch(`/api/result?jobId=${newJobId}&format=json`);
              if (!resultRes.ok) {
                // 結果取得エラーでも処理を続行
                setMessage(`結果取得エラー: HTTP ${resultRes.status}。手動でエクスポートをお試しください。`);
                setLoading(false);
                return;
              }
              
              const resultData: CrawlResult = await resultRes.json();
              
              // データの整合性チェック
              if (resultData && resultData.root && Array.isArray(resultData.pages)) {
                setResult({
                  root: resultData.root,
                  pages: resultData.pages || [],
                  edges: resultData.edges || {},
                  errors: resultData.errors || [],
                });
                setMessage(''); // 成功時はエラーメッセージをクリア
              } else {
                setMessage('結果データの形式が無効です。手動でエクスポートをお試しください。');
              }
            } catch (resultErr: any) {
              // 結果取得エラーでも処理を続行
              setMessage(`結果取得エラー: ${resultErr.message}。手動でエクスポートをお試しください。`);
            }
            setLoading(false);
          } else if (progressData.status === 'failed' || progressData.status === 'stopped') {
            if (pollIntervalRef.current) {
              clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            setMessage(progressData.error || 'クロールが失敗または停止しました');
            setLoading(false);
          }
        } catch (err: any) {
          consecutive404Count++;
          // ネットワークエラーなどは連続エラーとしてカウント
          if (consecutive404Count >= maxConsecutive404 && (Date.now() - lastSuccessTime) > 5000) {
            // 連続エラーが続いた場合のみエラー表示して停止
            if (pollIntervalRef.current) {
              clearInterval(pollIntervalRef.current);
              pollIntervalRef.current = null;
            }
            setMessage(`進捗取得エラー: ${err.message}（連続エラーが続きました）`);
            setLoading(false);
          }
          // リトライ可能な場合は次のポーリングまで待機（処理を続行）
        }
      };

      // ジョブが確実に作成されるまで少し待機してからポーリング開始
      setTimeout(() => {
        // 初回実行
        pollProgress();
        
        // 1秒ごとにポーリング
        pollIntervalRef.current = setInterval(pollProgress, 1000);
      }, 500); // 500ms待機してからポーリング開始
    } catch (e: any) {
      setMessage(e.message || 'Error');
      setLoading(false);
      setStatus('idle');
    }
  }

  async function stopCrawl() {
    if (jobId) {
      await fetch('/api/stop', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jobId }),
      });
      setStatus('stopped');
      setLoading(false);
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
    }
  }

  function exportFormat(format: 'json' | 'csv' | 'mermaid' | 'dot' | 'xml') {
    if (!jobId) return;
    
    const url = `/api/result?jobId=${jobId}&format=${format}`;
    window.open(url, '_blank');
  }

  return (
    <main style={{ maxWidth: 1200, margin: '0 auto', padding: 24 }}>
      <h1>サイトマップビジュアライザー</h1>
      <p>URLを入力して開始。サーバー側でクロールし、ツリーで表示します。</p>

      <div style={{ marginBottom: 16, padding: 16, backgroundColor: '#f5f5f5', borderRadius: 8 }}>
        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', marginBottom: 4 }}>URL</label>
          <input
            value={url}
            onChange={e => setUrl(e.target.value)}
            placeholder="https://example.com"
            style={{ padding: 8, width: '100%', border: '1px solid #ccc', borderRadius: 4 }}
            disabled={loading}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
          <div>
            <label style={{ display: 'block', marginBottom: 4 }}>最大ページ数</label>
            <input
              type="number"
              value={maxPages}
              onChange={e => setMaxPages(parseInt(e.target.value) || 1000)}
              min={1}
              max={1000}
              style={{ padding: 8, width: '100%', border: '1px solid #ccc', borderRadius: 4 }}
              disabled={loading}
            />
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 4 }}>最大深度</label>
            <input
              type="number"
              value={maxDepth}
              onChange={e => setMaxDepth(parseInt(e.target.value) || 10)}
              min={1}
              max={20}
              style={{ padding: 8, width: '100%', border: '1px solid #ccc', borderRadius: 4 }}
              disabled={loading}
            />
          </div>
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="checkbox"
              checked={includeSubdomains}
              onChange={e => setIncludeSubdomains(e.target.checked)}
              disabled={loading}
            />
            サブドメインを含む
          </label>
        </div>

        <div style={{ marginBottom: 12 }}>
          <label style={{ display: 'block', marginBottom: 4 }}>除外パターン（カンマ区切り）</label>
          <input
            value={excludePatterns}
            onChange={e => setExcludePatterns(e.target.value)}
            placeholder="/wp-admin,/admin"
            style={{ padding: 8, width: '100%', border: '1px solid #ccc', borderRadius: 4 }}
            disabled={loading}
          />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
        <button
          onClick={startCrawl}
          disabled={!url || (loading && status !== 'completed')}
          style={{
            padding: '8px 16px',
            backgroundColor: (loading && status !== 'completed') ? '#ccc' : '#0070f3',
            color: 'white',
            border: 'none',
            borderRadius: 4,
            cursor: (loading && status !== 'completed') ? 'not-allowed' : 'pointer',
          }}
        >
          {loading && status !== 'completed' ? 'クロール中…' : status === 'completed' ? '完了' : '開始'}
        </button>
        {loading && status !== 'completed' && (
          <button
            onClick={stopCrawl}
            style={{
              padding: '8px 16px',
              backgroundColor: '#dc3545',
              color: 'white',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
            }}
          >
            停止
          </button>
        )}
        </div>
      </div>

      {progress && (
        <div style={{ marginBottom: 16, padding: 12, backgroundColor: '#e8f4f8', borderRadius: 4 }}>
          <div style={{ marginBottom: 8 }}>
            <strong>進捗:</strong> 訪問済 {progress.visited} / キュー {progress.queued} / エラー {progress.errors}
          </div>
          {progress.currentUrl && (
            <div style={{ fontSize: '0.9em', color: '#666' }}>現在: {progress.currentUrl}</div>
          )}
          {(progress.visited > 0 || status === 'completed') && (
            <div style={{ marginTop: 8 }}>
              <div
                style={{
                  width: '100%',
                  height: 20,
                  backgroundColor: '#ddd',
                  borderRadius: 10,
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${(() => {
                      // 完了時またはキューが0の時は100%
                      if (status === 'completed' || (progress && progress.queued === 0 && progress.visited > 0)) {
                        return 100;
                      }
                      // それ以外は訪問済み数 / 最大ページ数
                      return Math.min((progress.visited / maxPages) * 100, 100);
                    })()}%`,
                    height: '100%',
                    backgroundColor: status === 'completed' ? '#28a745' : '#0070f3',
                    transition: 'width 0.3s',
                  }}
                />
              </div>
              <div style={{ marginTop: 4, fontSize: '0.85em', color: '#666', textAlign: 'right' }}>
                {(() => {
                  if (status === 'completed' || (progress && progress.queued === 0 && progress.visited > 0)) {
                    return '100% - 完了';
                  }
                  const percentage = Math.min((progress.visited / maxPages) * 100, 100);
                  return `${Math.round(percentage)}%`;
                })()}
              </div>
            </div>
          )}
        </div>
      )}

      {message && (
        <div style={{ padding: 12, backgroundColor: '#fff3cd', color: '#856404', borderRadius: 4, marginBottom: 16 }}>
          {message}
        </div>
      )}

      {result && (
        <div>
          <div style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong>ページ数:</strong> {result.pages?.length || 0} / <strong>エラー:</strong> {result.errors?.length || 0}
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button onClick={() => exportFormat('json')} style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}>
                JSON
              </button>
              <button onClick={() => exportFormat('csv')} style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}>
                CSV
              </button>
              <button onClick={() => exportFormat('mermaid')} style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}>
                Mermaid
              </button>
              <button onClick={() => exportFormat('dot')} style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}>
                DOT
              </button>
              <button onClick={() => exportFormat('xml')} style={{ padding: '6px 12px', border: '1px solid #ccc', borderRadius: 4, cursor: 'pointer' }}>
                XML
              </button>
            </div>
          </div>
          <TreeView root={result.root} edges={result.edges || {}} pages={result.pages || []} />
        </div>
      )}

      <div style={{ marginTop: 48, padding: 16, backgroundColor: '#f8f9fa', borderRadius: 8, border: '1px solid #dee2e6' }}>
        <h2 style={{ marginTop: 0, marginBottom: 12, fontSize: '1.1em', color: '#495057' }}>注意事項</h2>
        <ul style={{ margin: 0, paddingLeft: 20, color: '#6c757d', lineHeight: 1.8 }}>
          <li>
            <strong>JavaScriptでレンダリングされるサイトについて：</strong>
            Studioなど、Nuxt.jsベースのSPA（Single Page Application）や、React/VueなどのJavaScriptフレームワークを使用しているサイトで、リンクがJavaScriptで動的にレンダリングされる場合は、静的HTML解析ではリンクを抽出できないため、分析できません。
          </li>
          <li>
            <strong>対応サイト：</strong>
            サーバーサイドでHTMLが完全に生成されている従来型のWebサイト（WordPress、Laravel、静的サイトなど）が対象です。
          </li>
          <li>
            <strong>robots.txt：</strong>
            クローラーはrobots.txtのDisallowディレクティブを尊重します。禁止されているパスは訪問しません。
          </li>
          <li>
            <strong>クロール速度：</strong>
            サーバーへの負荷を避けるため、リクエスト間に遅延を設けています（デフォルト: 250ms）。大量のページをクロールする場合、完了まで時間がかかることがあります。
          </li>
        </ul>
      </div>
    </main>
  );
}
