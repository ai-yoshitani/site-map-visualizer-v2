/**
 * メインクローラー実装（BFS優先、robots.txt尊重、タイムアウト・再試行）
 */

import * as cheerio from 'cheerio';
import pLimit from 'p-limit';
import { fetchRobots, isAllowed, hasNoFollow } from './robots';
import {
  normalizeUrl,
  isSameOrigin,
  isBinaryUrl,
  matchesExcludePattern,
  depthFromOrigin,
  validateUrl,
  STRIP_QUERY_KEYS,
  DEFAULT_EXCLUDE_PATTERNS,
} from './url-utils';
import { discoverSitemapUrls } from './sitemap';

export type CrawlOptions = {
  url: string;
  maxPages?: number;
  maxDepth?: number;
  delayMs?: number;
  concurrency?: number;
  includeSubdomains?: boolean;
  excludePatterns?: string[];
  headlessBudgetPercent?: number;
  onProgress?: (progress: CrawlProgress) => void;
  onStop?: () => boolean;
};

export type CrawlProgress = {
  visited: number;
  queued: number;
  errors: number;
  currentUrl?: string;
};

export type PageInfo = {
  url: string;
  title?: string;
  status: number;
  depth: number;
  parent?: string;
  children: string[];
  error?: string;
};

export type CrawlOutput = {
  root: string;
  pages: PageInfo[];
  edges: Record<string, string[]>;
  errors: { url: string; error: string }[];
};

const DEFAULT_OPTIONS = {
  maxPages: 1000,
  maxDepth: 10,
  concurrency: 4,
  delayMs: 250,
  includeSubdomains: false,
  excludePatterns: DEFAULT_EXCLUDE_PATTERNS,
  headlessBudgetPercent: 10,
};

/**
 * 指数バックオフで再試行
 */
async function fetchWithRetry(url: string, retries: number = 2): Promise<Response> {
  let lastError: Error | null = null;
  
  for (let i = 0; i <= retries; i++) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 接続タイムアウト10秒
      
      const res = await fetch(url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'SiteMapVisualizer/1.0' },
      });
      
      clearTimeout(timeoutId);
      
      // 429/503の場合は指数バックオフ
      if (res.status === 429 || res.status === 503) {
        if (i < retries) {
          const delay = Math.min(1000 * Math.pow(2, i), 30000); // 最大30秒
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
      }
      
      return res;
    } catch (error: any) {
      lastError = error;
      if (i < retries) {
        const delay = Math.min(1000 * Math.pow(2, i), 30000);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  
  throw lastError || new Error('fetch failed');
}

/**
 * ページタイトル取得
 */
function extractTitle(html: string): string | undefined {
  try {
    const $ = cheerio.load(html);
    return $('title').first().text().trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * リンク抽出
 */
function extractLinks(html: string, baseUrl: string, robots: any, excludePatterns: string[], origin: string, includeSubdomains: boolean): string[] {
  try {
    const $ = cheerio.load(html);
    const linksSet = new Set<string>();
    let extractedCount = 0;
    let filteredCount = 0;
    const filterReasons: Record<string, number> = {
      normalizeFailed: 0,
      notSameOrigin: 0,
      excludePattern: 0,
      binaryFile: 0,
      robotsDisallowed: 0,
      invalidUrl: 0,
    };
    
    // デバッグ: HTMLのサイズと<a>タグの数を確認
    const allLinks = $('a[href]');
    const htmlLength = html.length;
    const linkCount = allLinks.length;
    console.error(`[extractLinks] HTML length: ${htmlLength}, Found <a[href]> tags: ${linkCount}`);
    
    // リンクが見つからない場合、HTMLの最初の500文字をログ出力
    if (linkCount === 0 && htmlLength > 0) {
      console.error(`[extractLinks] No links found! HTML preview (first 500 chars): ${html.substring(0, 500)}`);
    }
    
    $('a[href]').each((_, el) => {
      const href = $(el).attr('href')?.trim();
      if (!href) return;
      
      try {
        const abs = normalizeUrl(new URL(href, baseUrl).toString());
        if (!abs) {
          filteredCount++;
          filterReasons.normalizeFailed++;
          return;
        }
        
        extractedCount++;
        
        // 同一オリジンチェック（サブドメイン設定を含む）
        const sameOrigin = isSameOrigin(abs, origin, includeSubdomains);
        if (!sameOrigin) {
          filteredCount++;
          filterReasons.notSameOrigin++;
          if (filterReasons.notSameOrigin <= 5) {
            console.error(`[extractLinks] Filtered (not same origin): ${abs}, origin: ${origin}, includeSubdomains: ${includeSubdomains}`);
            try {
              const absUrl = new URL(abs);
              const originUrl = new URL(origin);
              console.error(`[extractLinks]   abs origin: ${absUrl.origin}, target origin: ${originUrl.origin}`);
            } catch {}
          }
          return;
        }
        
        const u = new URL(abs);
        const fullPath = u.pathname + u.search;
        
        // 除外パターン
        if (matchesExcludePattern(abs, excludePatterns)) {
          filteredCount++;
          filterReasons.excludePattern++;
          if (filterReasons.excludePattern <= 3) {
            console.error(`[extractLinks] Filtered (exclude pattern): ${abs}`);
          }
          return;
        }
        
        // バイナリファイル
        if (isBinaryUrl(abs)) {
          filteredCount++;
          filterReasons.binaryFile++;
          return;
        }
        
        // robots.txt
        if (!isAllowed(u.pathname, robots)) {
          filteredCount++;
          filterReasons.robotsDisallowed++;
          if (filterReasons.robotsDisallowed <= 3) {
            console.error(`[extractLinks] Filtered (robots.txt): ${abs}, pathname: ${u.pathname}`);
          }
          return;
        }
        
        linksSet.add(abs);
      } catch (e: any) {
        // 無効なURLはスキップ
        filteredCount++;
        filterReasons.invalidUrl++;
        if (filterReasons.invalidUrl <= 3) {
          console.error(`[extractLinks] Filtered (invalid URL): ${href}, error: ${e.message}`);
        }
      }
    });
    
    console.error(`[extractLinks] From ${baseUrl}: Found ${extractedCount} links, filtered ${filteredCount}, valid ${linksSet.size}`);
    console.error(`[extractLinks] Filter reasons:`, filterReasons);
    if (linksSet.size > 0) {
      console.error(`[extractLinks] Sample valid links:`, Array.from(linksSet).slice(0, 5));
    }
    
    return Array.from(linksSet);
  } catch (error) {
    console.error(`[extractLinks] Error parsing HTML from ${baseUrl}:`, error);
    return [];
  }
}

/**
 * メインクロール関数
 */
export async function crawl(opts: CrawlOptions): Promise<CrawlOutput> {
  console.error('[crawl] ===== CRAWL FUNCTION CALLED =====');
  console.error('[crawl] Starting crawl with options:', { url: opts.url, maxPages: opts.maxPages, maxDepth: opts.maxDepth });
  
  const options = { ...DEFAULT_OPTIONS, ...opts };
  const { url, maxPages, maxDepth, delayMs, concurrency, includeSubdomains, excludePatterns, onProgress, onStop } = options;
  
  console.error('[crawl] Options merged:', { url, maxPages, maxDepth, delayMs, concurrency, includeSubdomains });
  
  // URLバリデーション
  const validation = validateUrl(url);
  if (!validation.valid) {
    throw new Error(`Invalid URL: ${validation.error}`);
  }
  
  const root = normalizeUrl(url);
  if (!root) throw new Error('Invalid URL');
  
  console.log(`[crawl] Root URL: ${root}`);
  const origin = new URL(root).origin;
  console.log(`[crawl] Origin: ${origin}, IncludeSubdomains: ${includeSubdomains}`);
  
  const robots = await fetchRobots(origin);
  console.error(`[crawl] Robots.txt: ${robots.disallows.length} disallow rules`);
  if (robots.disallows.length > 0) {
    console.error(`[crawl] Robots.txt disallows:`, robots.disallows);
  }
  
  // サイトマップURL取得（初期キューに追加）
  const sitemapUrls = await discoverSitemapUrls(origin);
  console.log(`[crawl] Sitemap URLs found: ${sitemapUrls.length}`);
  
  const initialQueue = new Set<string>([root, ...sitemapUrls]);
  
  const q: string[] = Array.from(initialQueue);
  const visited = new Map<string, PageInfo>();
  const seen = new Set<string>();
  const errors: { url: string; error: string }[] = [];
  const limit = pLimit(concurrency);
  
  let visitedCount = 0;
  let errorCount = 0;
  
  // 初期状態をキューに追加
  q.forEach(u => seen.add(u));
  console.error(`[crawl] ===== BEFORE BFS LOOP =====`);
  console.error(`[crawl] Initial queue size: ${q.length}, Starting BFS...`);
  console.error(`[crawl] Queue contents:`, q.slice(0, 5));
  console.error(`[crawl] MaxPages: ${maxPages}, Visited.size: ${visited.size}`);
  
  async function visit(cur: string): Promise<void> {
    console.log(`[visit] Starting visit to: ${cur}`);
    
    if (onStop && onStop()) {
      console.log(`[visit] ${cur}: Stopped by user`);
      return; // 停止要求
    }
    
    if (visited.has(cur)) {
      console.log(`[visit] ${cur}: Already visited`);
      return;
    }
    
    if (visited.size >= maxPages) {
      console.log(`[visit] ${cur}: Max pages reached (${visited.size}/${maxPages})`);
      return;
    }
    
    const depth = depthFromOrigin(origin, cur);
    console.log(`[visit] ${cur}: Depth=${depth}, maxDepth=${maxDepth}`);
    if (depth > maxDepth) {
      console.log(`[visit] ${cur}: Skipped (depth ${depth} > maxDepth ${maxDepth})`);
      return;
    }
    
    // 同一オリジンチェック
    if (!isSameOrigin(cur, origin, includeSubdomains)) {
      console.log(`[visit] ${cur}: Skipped (not same origin)`);
      return;
    }
    
    console.log(`[visit] ${cur}: Fetching...`);
    
    try {
      const res = await fetchWithRetry(cur);
      
      let html = '';
      let title: string | undefined;
      let links: string[] = [];
      
      if (!res.ok) {
        // 非200はエラーとして記録（404など）
        errorCount++;
        errors.push({ url: cur, error: `HTTP ${res.status}` });
        
        // 404でもHTMLが返される可能性があるので、リンクを抽出を試みる
        try {
          html = await res.text();
          title = extractTitle(html);
          links = extractLinks(html, cur, robots, excludePatterns, origin, includeSubdomains);
          
          console.log(`[visit] ${cur} (HTTP ${res.status}): Extracted ${links.length} links`);
        } catch {
          // HTML取得失敗時は空配列のまま
          html = '';
        }
        
        // エラーとして記録（リンクがあれば子として含める）
        visited.set(cur, {
          url: cur,
          title,
          status: res.status,
          depth,
          children: links,
          error: `HTTP ${res.status}`,
        });
        
        // 404でもリンクがあればクロールを続行
        if (links.length > 0) {
          visitedCount++;
          // 新しいリンクをキューに追加
          for (const link of links) {
            if (seen.size >= maxPages) break;
            
            if (!seen.has(link)) {
              const linkDepth = depthFromOrigin(origin, link);
              if (linkDepth <= maxDepth && isSameOrigin(link, origin, includeSubdomains)) {
                seen.add(link);
                q.push(link);
              }
            }
          }
        }
        
        if (onProgress) {
          onProgress({
            visited: visited.size,
            queued: q.length,
            errors: errorCount,
            currentUrl: cur,
          });
        }
        
        // ディレイ後、次のページへ（クロールを続行）
        if (delayMs > 0) {
          await new Promise(resolve => setTimeout(resolve, delayMs));
        }
        return;
      }
      
      html = await res.text();
      console.error(`[visit] ${cur}: HTML received, length: ${html.length}`);
      console.error(`[visit] ${cur}: Content-Type: ${res.headers.get('content-type')}`);
      if (html.length === 0) {
        console.error(`[visit] ${cur}: WARNING - HTML is empty!`);
      }
      
      title = extractTitle(html);
      links = extractLinks(html, cur, robots, excludePatterns, origin, includeSubdomains);
      
      console.log(`[visit] ${cur}: Extracted ${links.length} links`);
      
      const pageInfo: PageInfo = {
        url: cur,
        title,
        status: res.status,
        depth,
        children: links,
      };
      
      visited.set(cur, pageInfo);
      visitedCount++;
      
      // 新しいリンクをキューに追加
      let addedToQueue = 0;
      let skippedFromQueue = 0;
      for (const link of links) {
        if (seen.size >= maxPages) {
          skippedFromQueue++;
          continue;
        }
        
        if (!seen.has(link)) {
          const linkDepth = depthFromOrigin(origin, link);
          if (linkDepth <= maxDepth && isSameOrigin(link, origin, includeSubdomains)) {
            seen.add(link);
            q.push(link);
            addedToQueue++;
          } else {
            skippedFromQueue++;
            if (linkDepth > maxDepth) {
              console.log(`[visit] Skipped ${link}: depth ${linkDepth} > maxDepth ${maxDepth}`);
            } else if (!isSameOrigin(link, origin, includeSubdomains)) {
              console.log(`[visit] Skipped ${link}: not same origin`);
            }
          }
        } else {
          skippedFromQueue++;
        }
      }
      
      if (links.length > 0) {
        console.log(`[visit] ${cur}: Added ${addedToQueue} links to queue, skipped ${skippedFromQueue}`);
      }
      
      if (onProgress) {
        onProgress({
          visited: visited.size,
          queued: q.length,
          errors: errorCount,
          currentUrl: cur,
        });
      }
      
      // ディレイ
      if (delayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, delayMs));
      }
    } catch (e: any) {
      errorCount++;
      const errorMsg = e?.message || 'fetch-failed';
      errors.push({ url: cur, error: errorMsg });
      visited.set(cur, {
        url: cur,
        status: 0,
        depth,
        children: [],
        error: errorMsg,
      });
      
      if (onProgress) {
        onProgress({
          visited: visited.size,
          queued: q.length,
          errors: errorCount,
          currentUrl: cur,
        });
      }
    }
  }
  
  // BFS実行
  console.error(`[crawl] ===== ENTERING BFS LOOP =====`);
  console.error(`[crawl] Queue length: ${q.length}, Visited: ${visited.size}, MaxPages: ${maxPages}`);
  
  let iteration = 0;
  while (q.length > 0 && visited.size < maxPages) {
    if (onStop && onStop()) {
      console.error(`[BFS] Stopped by user`);
      break;
    }
    
    iteration++;
    console.error(`[BFS] ===== ITERATION ${iteration} =====`);
    console.error(`[BFS] Iteration ${iteration}: Queue length=${q.length}, Visited=${visited.size}, MaxPages=${maxPages}`);
    
    const batch = q.splice(0, concurrency);
    console.log(`[BFS] Processing batch of ${batch.length} URLs: ${batch.slice(0, 3).join(', ')}${batch.length > 3 ? '...' : ''}`);
    
    await Promise.all(batch.map(u => limit(() => visit(u))));
    
    console.log(`[BFS] After iteration ${iteration}: Queue length=${q.length}, Visited=${visited.size}`);
    
    // キューが空にならないように、バッチ処理後に再確認
    if (q.length === 0 && visited.size < maxPages) {
      console.log(`[BFS] Queue empty but not reached maxPages. Visited: ${visited.size}, MaxPages: ${maxPages}`);
    }
  }
  
  console.log(`[BFS] Finished: Visited=${visited.size}, Queue length=${q.length}, MaxPages=${maxPages}`);
  
  // エッジ構築
  const edges: Record<string, string[]> = {};
  const pages: PageInfo[] = [];
  
  for (const [url, info] of visited.entries()) {
    edges[url] = info.children;
    pages.push(info);
  }
  
  console.log(`[crawl] Returning result: ${pages.length} pages, ${Object.keys(edges).length} edges, ${errors.length} errors`);
  console.log(`[crawl] Sample pages:`, pages.slice(0, 3).map(p => ({ url: p.url, children: p.children.length })));
  
  return { root, pages, edges, errors };
}
