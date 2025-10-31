/**
 * エクスポート機能のユニットテスト
 */

import { exportJson, exportCsv, exportMermaid, exportDot, exportXml } from '../lib/export';
import type { CrawlOutput } from '../lib/crawler';

const mockData: CrawlOutput = {
  root: 'https://example.com',
  pages: [
    {
      url: 'https://example.com',
      title: 'Home',
      status: 200,
      depth: 0,
      children: ['https://example.com/page'],
    },
    {
      url: 'https://example.com/page',
      title: 'Page',
      status: 200,
      depth: 1,
      children: [],
    },
  ],
  edges: {
    'https://example.com': ['https://example.com/page'],
    'https://example.com/page': [],
  },
  errors: [],
};

describe('exportJson', () => {
  test('JSON形式で出力', () => {
    const result = exportJson(mockData);
    expect(result).toContain('"root":"https://example.com"');
    expect(result).toContain('"pages"');
  });
});

describe('exportCsv', () => {
  test('CSV形式で出力', () => {
    const result = exportCsv(mockData);
    expect(result).toContain('URL,Title,Status,Depth,Error');
    expect(result).toContain('https://example.com');
  });
});

describe('exportMermaid', () => {
  test('Mermaid形式で出力', () => {
    const result = exportMermaid(mockData);
    expect(result).toContain('mindmap');
    expect(result).toContain('https://example.com');
  });
});

describe('exportDot', () => {
  test('DOT形式で出力', () => {
    const result = exportDot(mockData);
    expect(result).toContain('digraph SiteMap');
    expect(result).toContain('rankdir=TB');
  });
});

describe('exportXml', () => {
  test('XML形式で出力', () => {
    const result = exportXml(mockData);
    expect(result).toContain('<?xml');
    expect(result).toContain('<urlset');
    expect(result).toContain('<loc>https://example.com</loc>');
  });
});

