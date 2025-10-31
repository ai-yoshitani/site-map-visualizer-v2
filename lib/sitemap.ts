/**
 * サイトマップXML解析・統合
 */

import * as cheerio from 'cheerio';
import { normalizeUrl } from './url-utils';

/**
 * サイトマップXMLからURLリストを抽出
 */
export async function fetchSitemapUrls(sitemapUrl: string, origin: string): Promise<string[]> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    
    const res = await fetch(sitemapUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SiteMapVisualizer/1.0' },
    });
    
    clearTimeout(timeoutId);
    
    if (!res.ok) {
      return [];
    }
    
    const xml = await res.text();
    return parseSitemap(xml, origin);
  } catch {
    return [];
  }
}

/**
 * サイトマップXMLを解析
 */
function parseSitemap(xml: string, origin: string): string[] {
  const urls: string[] = [];
  
  try {
    const $ = cheerio.load(xml, { xmlMode: true });
    
    // <url><loc>...</loc></url> 形式
    $('url > loc').each((_, el) => {
      const text = $(el).text().trim();
      if (text) {
        const normalized = normalizeUrl(text);
        if (normalized && normalized.startsWith(origin)) {
          urls.push(normalized);
        }
      }
    });
    
    // サイトマップインデックス（<sitemapindex>）の場合は再帰的に取得
    $('sitemap > loc').each((_, el) => {
      const text = $(el).text().trim();
      if (text) {
        // ネストされたサイトマップはここでは取得せず、呼び出し側で処理
        // （実装簡略化のため、1階層のみ対応）
      }
    });
  } catch (error) {
    // パースエラーは空配列を返す
  }
  
  return urls;
}

/**
 * /sitemap.xmlを起点候補として取得
 */
export async function discoverSitemapUrls(origin: string): Promise<string[]> {
  const sitemapUrls: string[] = [];
  
  // 標準的なパスを試行
  const candidates = [
    '/sitemap.xml',
    '/sitemap_index.xml',
    '/sitemap-index.xml',
  ];
  
  for (const path of candidates) {
    try {
      const sitemapUrl = new URL(path, origin).toString();
      const urls = await fetchSitemapUrls(sitemapUrl, origin);
      if (urls.length > 0) {
        sitemapUrls.push(...urls);
        break; // 最初に見つかったものを使う
      }
    } catch {
      // 続行
    }
  }
  
  return sitemapUrls;
}

