import { NextRequest } from 'next/server';
import { jobManager } from '@/lib/job-manager';
import { exportData, getMimeType, getFileExtension, type ExportFormat } from '@/lib/export';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/result?jobId=xxx&format=json|csv|mermaid|dot|xml - 結果取得・エクスポート
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const jobId = searchParams.get('jobId');
    const format = (searchParams.get('format') || 'json') as ExportFormat;
    
    if (!jobId) {
      return new Response(JSON.stringify({ error: 'jobId is required' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    const validFormats: ExportFormat[] = ['json', 'csv', 'mermaid', 'dot', 'xml'];
    if (!validFormats.includes(format)) {
      return new Response(JSON.stringify({ error: `Invalid format. Allowed: ${validFormats.join(', ')}` }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    const job = jobManager.getJob(jobId);
    if (!job) {
      return new Response(JSON.stringify({ error: 'Job not found' }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    // ジョブが完了していない、または結果がない場合
    if (!job.result) {
      return new Response(JSON.stringify({ error: 'Job result not available yet' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    // 実質的に完了しているかチェック（訪問済みがあり、キューが0）
    const isEffectivelyComplete = job.status === 'completed' ||
      (job.progress && job.progress.visited > 0 && job.progress.queued === 0);
    
    if (!isEffectivelyComplete) {
      return new Response(JSON.stringify({ 
        error: 'Job not completed yet',
        status: job.status,
        progress: job.progress,
      }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    const content = exportData(job.result, format);
    const mimeType = getMimeType(format);
    const ext = getFileExtension(format);
    
    return new Response(content, {
      headers: {
        'content-type': mimeType,
        'content-disposition': `attachment; filename="sitemap.${ext}"`,
      },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || 'Internal error' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}

