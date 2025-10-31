/**
 * robots.txt解析のユニットテスト
 */

import { fetchRobots, isAllowed, parseRobots } from '../lib/robots';

describe('parseRobots', () => {
  test('Disallowパターン解析', () => {
    const text = `
User-agent: *
Disallow: /admin/
Disallow: /private/
`;
    const robots = parseRobots(text);
    expect(robots.disallows).toContain('/admin/');
    expect(robots.disallows).toContain('/private/');
  });

  test('Crawl-delay解析', () => {
    const text = `
User-agent: *
Crawl-delay: 5
`;
    const robots = parseRobots(text);
    expect(robots.crawlDelay).toBe(5);
  });
});

describe('isAllowed', () => {
  test('許可パス', () => {
    const robots = { disallows: ['/admin'] };
    expect(isAllowed('/page', robots)).toBe(true);
  });

  test('拒否パス', () => {
    const robots = { disallows: ['/admin'] };
    expect(isAllowed('/admin/page', robots)).toBe(false);
  });

  test('空のdisallowsはすべて許可', () => {
    const robots = { disallows: [] };
    expect(isAllowed('/any/path', robots)).toBe(true);
  });
});

// parseRobotsはエクスポート済み

