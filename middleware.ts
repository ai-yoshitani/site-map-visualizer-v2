import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * CORS対策：APIはサーバー側で実行、ブラウザから直接他ドメイン取得をさせない
 */
export function middleware(request: NextRequest) {
  // APIエンドポイントは同一オリジンのみ許可
  if (request.nextUrl.pathname.startsWith('/api/')) {
    const origin = request.headers.get('origin');
    const referer = request.headers.get('referer');
    
    // 同一オリジンからのリクエストのみ許可（開発環境では緩和）
    if (process.env.NODE_ENV === 'production') {
      const host = request.headers.get('host');
      if (origin && !origin.includes(host || '')) {
        return new NextResponse('Forbidden', { status: 403 });
      }
    }
    
    // CORSヘッダー設定
    const response = NextResponse.next();
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-XSS-Protection', '1; mode=block');
    return response;
  }
  
  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};

