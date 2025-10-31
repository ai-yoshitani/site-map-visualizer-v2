import { NextRequest } from 'next/server';
import { jobManager } from '@/lib/job-manager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/stop - ジョブ停止
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { jobId } = body || {};
    
    if (!jobId) {
      return new Response(JSON.stringify({ error: 'jobId is required' }), {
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
    
    jobManager.stopJob(jobId);
    
    return new Response(JSON.stringify({ success: true }), {
      headers: { 'content-type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || 'Internal error' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}

