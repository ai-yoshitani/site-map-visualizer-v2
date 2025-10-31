/**
 * URL正規化・除外判定のユニットテスト
 */

import {
  normalizeUrl,
  isSameOrigin,
  isBinaryUrl,
  matchesExcludePattern,
  validateUrl,
  depthFromOrigin,
} from '../lib/url-utils';

describe('normalizeUrl', () => {
  test('末尾スラッシュ除去', () => {
    expect(normalizeUrl('https://example.com/page/')).toBe('https://example.com/page');
  });

  test('ハッシュ除去', () => {
    expect(normalizeUrl('https://example.com/page#section')).toBe('https://example.com/page');
  });

  test('UTMパラメータ除去', () => {
    expect(normalizeUrl('https://example.com/page?utm_source=test&id=123')).toBe('https://example.com/page?id=123');
  });

  test('スキーム・ホスト小文字化', () => {
    expect(normalizeUrl('HTTPS://EXAMPLE.COM/Page')).toBe('https://example.com/Page');
  });
});

describe('isSameOrigin', () => {
  const baseOrigin = 'https://example.com';

  test('同一オリジン', () => {
    expect(isSameOrigin('https://example.com/page', baseOrigin)).toBe(true);
  });

  test('異なるオリジン', () => {
    expect(isSameOrigin('https://other.com/page', baseOrigin)).toBe(false);
  });

  test('サブドメイン除外（デフォルト）', () => {
    expect(isSameOrigin('https://sub.example.com/page', baseOrigin, false)).toBe(false);
  });
});

describe('isBinaryUrl', () => {
  test('画像ファイル', () => {
    expect(isBinaryUrl('https://example.com/image.jpg')).toBe(true);
    expect(isBinaryUrl('https://example.com/image.png')).toBe(true);
  });

  test('PDFファイル', () => {
    expect(isBinaryUrl('https://example.com/doc.pdf')).toBe(true);
  });

  test('HTMLファイル', () => {
    expect(isBinaryUrl('https://example.com/page.html')).toBe(false);
  });
});

describe('matchesExcludePattern', () => {
  test('除外パターンマッチ', () => {
    expect(matchesExcludePattern('https://example.com/wp-admin', ['/wp-admin'])).toBe(true);
    expect(matchesExcludePattern('https://example.com/admin', ['/admin'])).toBe(true);
  });

  test('除外パターン不一致', () => {
    expect(matchesExcludePattern('https://example.com/page', ['/wp-admin'])).toBe(false);
  });
});

describe('validateUrl', () => {
  test('有効なURL', () => {
    expect(validateUrl('https://example.com').valid).toBe(true);
  });

  test('無効なスキーム', () => {
    expect(validateUrl('ftp://example.com').valid).toBe(false);
  });

  test('ローカルホスト拒否', () => {
    expect(validateUrl('http://localhost').valid).toBe(false);
    expect(validateUrl('http://127.0.0.1').valid).toBe(false);
  });
});

describe('depthFromOrigin', () => {
  const origin = 'https://example.com';

  test('ルート深度', () => {
    expect(depthFromOrigin(origin, 'https://example.com')).toBe(0);
  });

  test('深度1', () => {
    expect(depthFromOrigin(origin, 'https://example.com/page')).toBe(1);
  });

  test('深度2', () => {
    expect(depthFromOrigin(origin, 'https://example.com/page/sub')).toBe(2);
  });
});

