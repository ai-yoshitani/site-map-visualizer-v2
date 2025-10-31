import { NextRequest } from 'next/server';
import { jobManager } from '@/lib/job-manager';
import { validateUrl } from '@/lib/url-utils';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/crawl - クロールジョブ作成
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      url,
      maxPages = 1000,
      maxDepth = 10,
      delayMs = 250,
      concurrency = 4,
      includeSubdomains = false,
      excludePatterns = [],
      headlessBudgetPercent = 10,
    } = body || {};
    
    if (!url) {
      return new Response(JSON.stringify({ error: 'url is required' }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    // URLバリデーション
    const validation = validateUrl(url);
    if (!validation.valid) {
      return new Response(JSON.stringify({ error: `Invalid URL: ${validation.error}` }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    const jobId = jobManager.createJob({
      url,
      maxPages,
      maxDepth,
      delayMs,
      concurrency,
      includeSubdomains,
      excludePatterns,
      headlessBudgetPercent,
    });
    
    // ジョブが確実に作成されていることを確認
    const job = jobManager.getJob(jobId);
    if (!job) {
      console.error(`[Crawl API] Job creation failed: ${jobId}, Total jobs: ${jobManager.getJobCount()}`);
      return new Response(JSON.stringify({ error: 'Failed to create job' }), {
        status: 500,
        headers: { 'content-type': 'application/json' },
      });
    }
    
    console.log(`[Crawl API] Job created and verified: ${jobId}, Status: ${job.status}`);
    
    // 非同期で開始（エラーは記録するが処理は続行）
    // Promise.resolve()で次のイベントループで実行
    Promise.resolve().then(() => {
      jobManager.startJob(jobId).catch((error) => {
        console.error(`[Crawl API] Job start error for ${jobId}:`, error);
        // エラーをジョブに記録
        const failedJob = jobManager.getJob(jobId);
        if (failedJob) {
          failedJob.status = 'failed';
          failedJob.error = error.message || 'Failed to start job';
          failedJob.updatedAt = Date.now();
        }
      });
    });
    
    return new Response(JSON.stringify({ jobId }), {
      headers: { 'content-type': 'application/json' },
    });
  } catch (e: any) {
    return new Response(JSON.stringify({ error: e?.message || 'Internal error' }), {
      status: 500,
      headers: { 'content-type': 'application/json' },
    });
  }
}
