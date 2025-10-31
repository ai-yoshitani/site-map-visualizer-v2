'use client';

import { useMemo, useState, useCallback } from 'react';

type TreeViewProps = {
  root: string;
  edges: Record<string, string[]>;
  pages?: Array<{ url: string; title?: string; status?: number; error?: string }>;
};

export default function TreeView({ root, edges, pages = [] }: TreeViewProps) {
  const [searchQuery, setSearchQuery] = useState('');

  // 重複を排除した一意のURLリストを生成
  const uniquePages = useMemo(() => {
    const urlSet = new Set<string>();
    const unique: Array<{ url: string; title?: string; status?: number; error?: string }> = [];
    
    for (const page of pages) {
      if (!urlSet.has(page.url)) {
        urlSet.add(page.url);
        unique.push(page);
      }
    }
    
    // URLでソート
    return unique.sort((a, b) => a.url.localeCompare(b.url));
  }, [pages]);

  // 検索フィルタリング
  const filteredPages = useMemo(() => {
    if (!searchQuery) return uniquePages;
    
    const query = searchQuery.toLowerCase();
    return uniquePages.filter(page => {
      const urlMatch = page.url.toLowerCase().includes(query);
      const titleMatch = page.title?.toLowerCase().includes(query);
      return urlMatch || titleMatch;
    });
  }, [uniquePages, searchQuery]);

  // URLからパス部分を抽出
  const getPathName = useCallback((url: string): string => {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      if (pathname === '/' || pathname === '') {
        return '/';
      }
      const segments = pathname.split('/').filter(Boolean);
      return segments.length > 0 ? segments[segments.length - 1] : pathname;
    } catch {
      return url;
    }
  }, []);

  // URLから階層情報を取得
  const getUrlHierarchy = useCallback((url: string) => {
    try {
      const urlObj = new URL(url);
      const pathname = urlObj.pathname;
      const segments = pathname.split('/').filter(Boolean);
      const depth = segments.length;
      
      // 階層パス文字列を生成（例: "jp > about > developer"）
      const hierarchyPath = segments.length > 0 ? segments.join(' > ') : '/';
      
      return { depth, segments, hierarchyPath, hostname: urlObj.hostname };
    } catch {
      return { depth: 0, segments: [], hierarchyPath: url, hostname: '' };
    }
  }, []);

  return (
    <section>
      <div style={{ marginBottom: 8, fontSize: '0.9em', color: '#666' }}>
        {filteredPages.length} / {uniquePages.length} ページ
      </div>
      <input
        placeholder="検索（URL/タイトル部分一致）"
        value={searchQuery}
        onChange={e => setSearchQuery(e.target.value)}
        style={{
          padding: 8,
          margin: '8px 0',
          width: '100%',
          border: '1px solid #ccc',
          borderRadius: 4,
        }}
      />
      <div style={{ maxHeight: '70vh', overflow: 'auto', border: '1px solid #ddd', padding: 8, borderRadius: 4 }}>
        {filteredPages.length === 0 ? (
          <div style={{ padding: 16, textAlign: 'center', color: '#999' }}>
            表示するページがありません
          </div>
        ) : (
          <div>
            {filteredPages.map((page) => {
              const hasError = page.error || (page.status && page.status !== 200);
              const pathName = getPathName(page.url);
              const hierarchy = getUrlHierarchy(page.url);
              
              // エラー表示テキストの生成（パス+404形式）
              let errorText = '';
              if (hasError) {
                const status = page.status;
                if (status === 404) {
                  errorText = `${pathName} 404`;
                } else if (status && status !== 200) {
                  errorText = `${pathName} ${status}`;
                } else if (page.error) {
                  if (page.error.includes('404')) {
                    errorText = `${pathName} 404`;
                  } else {
                    errorText = page.error;
                  }
                }
              }

              // 階層のインデント幅（1階層あたり20px）
              const indentWidth = hierarchy.depth * 20;

              return (
                <div
                  key={page.url}
                  style={{
                    padding: '4px 8px',
                    marginBottom: 2,
                    borderBottom: '1px solid #eee',
                    color: hasError ? 'crimson' : 'inherit',
                    backgroundColor: searchQuery && (page.url.toLowerCase().includes(searchQuery.toLowerCase()) || page.title?.toLowerCase().includes(searchQuery.toLowerCase())) ? '#f0f0f0' : 'transparent',
                    paddingLeft: `${8 + indentWidth}px`,
                    borderLeft: hierarchy.depth > 0 ? `3px solid ${hierarchy.depth % 2 === 0 ? '#e0e0e0' : '#d0d0d0'}` : 'none',
                  }}
                  title={page.title ? `${page.title}\n${page.url}` : page.url}
                >
                  {/* 階層パス表示 */}
                  {hierarchy.depth > 0 && (
                    <div style={{ fontSize: '0.75em', color: '#999', marginBottom: 2 }}>
                      {hierarchy.segments.map((seg, idx) => (
                        <span key={idx}>
                          <span style={{ color: '#bbb' }}>{seg}</span>
                          {idx < hierarchy.segments.length - 1 && (
                            <span style={{ margin: '0 4px', color: '#ccc' }}>›</span>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                  
                  {page.title ? (
                    <div>
                      <strong>{page.title}</strong>
                      <div style={{ marginTop: 2 }}>
                        <a
                          href={page.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: '#0066cc', fontSize: '0.9em', textDecoration: 'underline' }}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {page.url}
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <a
                        href={page.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: hasError ? 'crimson' : '#0066cc', textDecoration: 'underline' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        {page.url}
                      </a>
                    </div>
                  )}
                  {errorText && (
                    <span style={{ color: 'crimson', fontSize: '0.8em', marginLeft: 8, fontWeight: 'bold' }}>
                      {errorText}
                    </span>
                  )}
                  {/* 階層の深さを小さく表示 */}
                  <span style={{ fontSize: '0.7em', color: '#aaa', marginLeft: 8 }}>
                    (深度: {hierarchy.depth})
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
