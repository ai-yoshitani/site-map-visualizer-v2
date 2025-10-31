/**
 * エクスポート機能：JSON/CSV/Mermaid/DOT/XMLサイトマップ
 */

import type { CrawlOutput, PageInfo } from './crawler';

export type ExportFormat = 'json' | 'csv' | 'mermaid' | 'dot' | 'xml';

/**
 * JSONエクスポート
 */
export function exportJson(data: CrawlOutput): string {
  return JSON.stringify(data, null, 2);
}

/**
 * CSVエクスポート
 */
export function exportCsv(data: CrawlOutput): string {
  const lines: string[] = ['URL,Title,Status,Depth,Error'];
  
  for (const page of data.pages) {
    const url = escapeCsv(page.url);
    const title = escapeCsv(page.title || '');
    const status = page.status.toString();
    const depth = page.depth.toString();
    const error = escapeCsv(page.error || '');
    lines.push([url, title, status, depth, error].join(','));
  }
  
  return lines.join('\n');
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Mermaidエクスポート（mindmap形式）
 */
export function exportMermaid(data: CrawlOutput): string {
  const lines: string[] = ['mindmap', `  (${truncateUrl(data.root)})`];
  const seen = new Set<string>();
  
  function addNode(node: string, depth: number = 0, maxDepth: number = 5) {
    if (seen.has(node) || depth > maxDepth) return;
    seen.add(node);
    
    const children = (data.edges[node] || []).slice(0, 50); // 長さ制御
    const page = data.pages.find(p => p.url === node);
    const label = page?.title ? `${truncateUrl(node)}\n${page.title}` : truncateUrl(node);
    
    for (const child of children) {
      const indent = '  '.repeat(depth + 1);
      lines.push(`${indent}- ${truncateUrl(child)}`);
      addNode(child, depth + 1, maxDepth);
    }
  }
  
  addNode(data.root, 0);
  return lines.join('\n');
}

function truncateUrl(url: string, maxLen: number = 50): string {
  if (url.length <= maxLen) return url;
  return url.substring(0, maxLen - 3) + '...';
}

/**
 * Graphviz DOTエクスポート
 */
export function exportDot(data: CrawlOutput): string {
  const lines: string[] = ['digraph SiteMap {', '  rankdir=TB;', '  node [shape=box];'];
  const seen = new Set<string>();
  
  function addNode(url: string) {
    if (seen.has(url)) return;
    seen.add(url);
    
    const page = data.pages.find(p => p.url === url);
    const label = page?.title ? `${page.title}\\n${url}` : url;
    const nodeId = escapeDotId(url);
    lines.push(`  "${nodeId}" [label="${escapeDotLabel(label)}"];`);
    
    for (const child of data.edges[url] || []) {
      const childId = escapeDotId(child);
      lines.push(`  "${nodeId}" -> "${childId}";`);
      addNode(child);
    }
  }
  
  addNode(data.root);
  lines.push('}');
  return lines.join('\n');
}

function escapeDotId(url: string): string {
  return url.replace(/[^a-zA-Z0-9_]/g, '_');
}

function escapeDotLabel(label: string): string {
  return label.replace(/"/g, '\\"').replace(/\n/g, '\\n');
}

/**
 * XMLサイトマップエクスポート
 */
export function exportXml(data: CrawlOutput): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ];
  
  for (const page of data.pages) {
    if (page.status !== 200) continue; // 成功したページのみ
    
    lines.push('  <url>');
    lines.push(`    <loc>${escapeXml(page.url)}</loc>`);
    if (page.title) {
      lines.push(`    <title>${escapeXml(page.title)}</title>`);
    }
    lines.push('  </url>');
  }
  
  lines.push('</urlset>');
  return lines.join('\n');
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * 統合エクスポート関数
 */
export function exportData(data: CrawlOutput, format: ExportFormat): string {
  switch (format) {
    case 'json':
      return exportJson(data);
    case 'csv':
      return exportCsv(data);
    case 'mermaid':
      return exportMermaid(data);
    case 'dot':
      return exportDot(data);
    case 'xml':
      return exportXml(data);
    default:
      throw new Error(`Unsupported format: ${format}`);
  }
}

/**
 * MIMEタイプ取得
 */
export function getMimeType(format: ExportFormat): string {
  switch (format) {
    case 'json':
      return 'application/json';
    case 'csv':
      return 'text/csv';
    case 'mermaid':
      return 'text/plain';
    case 'dot':
      return 'text/plain';
    case 'xml':
      return 'application/xml';
    default:
      return 'text/plain';
  }
}

/**
 * ファイル拡張子取得
 */
export function getFileExtension(format: ExportFormat): string {
  switch (format) {
    case 'json':
      return 'json';
    case 'csv':
      return 'csv';
    case 'mermaid':
      return 'mmd';
    case 'dot':
      return 'dot';
    case 'xml':
      return 'xml';
    default:
      return 'txt';
  }
}

