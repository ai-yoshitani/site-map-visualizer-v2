/**
 * robots.txt解析・判定
 */

export type Robots = {
  disallows: string[];
  crawlDelay?: number;
};

/**
 * robots.txt取得（取得失敗時は安全側で制限弱めず）
 */
export async function fetchRobots(origin: string): Promise<Robots> {
  try {
    const robotsUrl = new URL('/robots.txt', origin);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000); // 10秒タイムアウト
    
    const res = await fetch(robotsUrl, {
      signal: controller.signal,
      headers: { 'User-Agent': 'SiteMapVisualizer/1.0' },
    });
    
    clearTimeout(timeoutId);
    
    if (!res.ok) {
      return { disallows: [] };
    }
    
    const text = await res.text();
    return parseRobots(text);
  } catch (error) {
    // 取得失敗時は空のdisallowsを返す（安全側）
    return { disallows: [] };
  }
}

/**
 * robots.txt解析
 */
export function parseRobots(text: string): Robots {
  const lines = text.split(/\r?\n/);
  const disallows: string[] = [];
  let inAll = false;
  let crawlDelay: number | undefined;
  
  for (const line of lines) {
    const l = line.trim();
    if (!l || l.startsWith('#')) continue;
    
    if (/^User-agent:\s*\*/i.test(l)) {
      inAll = true;
      continue;
    }
    if (/^User-agent:/i.test(l)) {
      inAll = false;
      continue;
    }
    
    if (inAll) {
      const disallowMatch = l.match(/^Disallow:\s*(.*)$/i);
      if (disallowMatch) {
        const path = disallowMatch[1].trim();
        // 空文字列のDisallowはすべて許可を意味するので、追加しない
        if (path === '') {
          // 空のDisallowは許可を意味するので、disallowsをクリア
          disallows.length = 0;
          continue;
        }
        disallows.push(path);
      }
      
      const delayMatch = l.match(/^Crawl-delay:\s*(\d+\.?\d*)/i);
      if (delayMatch) {
        crawlDelay = parseFloat(delayMatch[1]);
      }
    }
  }
  
  return { disallows: disallows.filter(Boolean), crawlDelay };
}

/**
 * パスがrobots.txtで許可されているか判定
 */
export function isAllowed(pathname: string, robots: Robots): boolean {
  // 空のdisallowsはすべて許可
  if (robots.disallows.length === 0) {
    return true;
  }
  
  // Disallowパターンマッチ
  for (const pattern of robots.disallows) {
    if (pattern === '/') {
      // すべて拒否
      return false;
    }
    // パスがDisallowパターンで始まるか
    if (pathname.startsWith(pattern)) {
      return false;
    }
  }
  
  return true;
}

/**
 * nofollow判定（meta robotsタグ）
 */
export function hasNoFollow($: any, url: string): boolean {
  // <meta name="robots" content="nofollow">
  const robotsMeta = $('meta[name="robots"]').attr('content') || '';
  if (robotsMeta.includes('nofollow')) {
    return true;
  }
  
  // <a rel="nofollow">（このページのリンクがnofollowかは別途判定）
  return false;
}
