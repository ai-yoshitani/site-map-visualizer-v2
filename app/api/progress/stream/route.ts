import { NextRequest } from 'next/server';
import { jobManager } from '@/lib/job-manager';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/progress/stream?jobId=xxx - Server-Sent Eventsで進捗配信
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const jobId = searchParams.get('jobId');
    
    if (!jobId) {
      return new Response('jobId is required', { status: 400 });
    }
    
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (data: any) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
        };
        
        // 初期状態送信
        const job = jobManager.getJob(jobId);
        if (!job) {
          controller.close();
          return;
        }
        
        send({
          status: job.status,
          progress: job.progress || { visited: 0, queued: 0, errors: 0 },
        });
        
        // ポーリングで更新（1秒ごと）
        const interval = setInterval(() => {
          const updatedJob = jobManager.getJob(jobId);
          if (!updatedJob) {
            clearInterval(interval);
            controller.close();
            return;
          }
          
          send({
            status: updatedJob.status,
            progress: updatedJob.progress || { visited: 0, queued: 0, errors: 0 },
          });
          
          if (updatedJob.status === 'completed' || updatedJob.status === 'failed' || updatedJob.status === 'stopped') {
            clearInterval(interval);
            send({
              status: updatedJob.status,
              progress: updatedJob.progress,
              result: updatedJob.result ? {
                root: updatedJob.result.root,
                pageCount: updatedJob.result.pages?.length || 0,
                errorCount: updatedJob.result.errors?.length || 0,
              } : undefined,
              error: updatedJob.error,
            });
            setTimeout(() => controller.close(), 1000);
          }
        }, 1000);
      },
    });
    
    return new Response(stream, {
      headers: {
        'content-type': 'text/event-stream',
        'cache-control': 'no-cache',
        'connection': 'keep-alive',
      },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || 'Internal error' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}

