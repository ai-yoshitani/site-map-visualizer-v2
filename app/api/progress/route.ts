import { NextRequest } from 'next/server';
import { jobManager } from '@/lib/job-manager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/progress?jobId=xxx - 進捗取得
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const jobId = searchParams.get('jobId');
    
    if (!jobId) {
      return new Response(JSON.stringify({ error: 'jobId is required' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    const job = jobManager.getJob(jobId);
    if (!job) {
      const allJobIds = jobManager.getAllJobIds();
      const jobCount = jobManager.getJobCount();
      console.log(`[Progress API] Job not found: ${jobId}, Total jobs: ${jobCount}, Job IDs: ${allJobIds.slice(0, 5).join(', ')}`);
      return new Response(JSON.stringify({ 
        error: 'Job not found',
        debug: {
          requestedJobId: jobId,
          totalJobs: jobCount,
          availableJobIds: allJobIds.slice(0, 10), // 最初の10個だけ返す
        }
      }), {
        status: 404,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    return new Response(JSON.stringify({
      status: job.status,
      progress: job.progress || { visited: 0, queued: 0, errors: 0 },
      result: job.result ? {
        root: job.result.root,
        pageCount: job.result.pages?.length || 0,
        errorCount: job.result.errors?.length || 0,
      } : undefined,
      error: job.error,
    }), {
      headers: { 'content-type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || 'Internal error' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}

