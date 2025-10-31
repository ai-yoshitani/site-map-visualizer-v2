/**
 * URL正規化・除外判定・訪問管理のユーティリティ
 */

export const STRIP_QUERY_KEYS = new Set([
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'gclid',
  'fbclid',
]);

export const DEFAULT_EXCLUDE_PATTERNS = [
  '/wp-admin',
  '/wp-json',
  '/admin',
  '/tag/',
  '/category/',
  '/feed',
  '/search?',
  '/login',
  '/logout',
];

const BINARY_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'svg', 'webp', 'ico',
  'pdf', 'zip', 'tar', 'gz', 'rar', '7z',
  'mp3', 'mp4', 'avi', 'mov', 'wmv',
  'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx',
]);

/**
 * URL正規化：スキーム/ホスト小文字化、#除去、utm_*等のトラッキングクエリ除去、末尾/正規化
 */
export function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    // スキーム・ホストを小文字化
    u.protocol = u.protocol.toLowerCase();
    u.hostname = u.hostname.toLowerCase();
    // ハッシュ除去
    u.hash = '';
    // トラッキングクエリ除去
    for (const key of STRIP_QUERY_KEYS) {
      u.searchParams.delete(key);
    }
    // 末尾/除去（ルートは除く）
    let result = u.toString();
    if (result.endsWith('/') && u.pathname !== '/') {
      result = result.slice(0, -1);
    }
    return result;
  } catch {
    return '';
  }
}

/**
 * 同一オリジン判定（サブドメイン除外オプション付き）
 */
export function isSameOrigin(url: string, baseOrigin: string, includeSubdomains: boolean = false): boolean {
  try {
    const u = new URL(url);
    const base = new URL(baseOrigin);
    
    if (includeSubdomains) {
      // サブドメイン含む: トップレベルドメインが同じか
      const uDomain = getTopLevelDomain(u.hostname);
      const baseDomain = getTopLevelDomain(base.hostname);
      return uDomain === baseDomain && u.protocol === base.protocol;
    } else {
      // 完全一致
      return u.origin === base.origin;
    }
  } catch {
    return false;
  }
}

function getTopLevelDomain(hostname: string): string {
  const parts = hostname.split('.');
  if (parts.length >= 2) {
    return parts.slice(-2).join('.');
  }
  return hostname;
}

/**
 * バイナリファイル判定
 */
export function isBinaryUrl(url: string): boolean {
  try {
    const u = new URL(url);
    const ext = u.pathname.split('.').pop()?.toLowerCase();
    return ext ? BINARY_EXTENSIONS.has(ext) : false;
  } catch {
    return false;
  }
}

/**
 * 除外パターンマッチ
 */
export function matchesExcludePattern(url: string, patterns: string[]): boolean {
  try {
    const u = new URL(url);
    const pathAndQuery = u.pathname + u.search;
    return patterns.some(pattern => pathAndQuery.includes(pattern));
  } catch {
    return false;
  }
}

/**
 * 管理画面パス判定
 */
export function isAdminPath(pathname: string): boolean {
  const adminPatterns = ['/wp-admin', '/wp-json', '/admin', '/login', '/logout'];
  return adminPatterns.some(pattern => pathname.startsWith(pattern));
}

/**
 * SSRF対策：ループバック/プライベートIP判定
 */
export function isPrivateOrLocalhost(hostname: string): boolean {
  // localhost, 127.x.x.x, ::1
  if (hostname === 'localhost' || hostname === '::1' || hostname.startsWith('127.')) {
    return true;
  }
  
  // プライベートIP判定（簡易版）
  const parts = hostname.split('.');
  if (parts.length === 4) {
    const [a, b] = [parseInt(parts[0]), parseInt(parts[1])];
    // 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  
  return false;
}

/**
 * URLバリデーション（SSRF対策含む）
 */
export function validateUrl(url: string): { valid: boolean; error?: string } {
  try {
    const u = new URL(url);
    
    // 許可スキーム
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return { valid: false, error: 'http/https only' };
    }
    
    // プライベートIP/ローカルホスト拒否
    if (isPrivateOrLocalhost(u.hostname)) {
      return { valid: false, error: 'private/localhost not allowed' };
    }
    
    return { valid: true };
  } catch {
    return { valid: false, error: 'invalid URL' };
  }
}

/**
 * パスから階層深度を計算
 */
export function depthFromOrigin(origin: string, url: string): number {
  try {
    const u = new URL(url);
    const base = new URL(origin);
    if (u.origin !== base.origin) return Infinity;
    
    const path = u.pathname;
    const segments = path.split('/').filter(Boolean);
    return segments.length;
  } catch {
    return Infinity;
  }
}

