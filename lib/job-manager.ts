/**
 * ジョブ管理（メモリベース、MVP）
 */

import type { CrawlOptions, CrawlOutput, CrawlProgress } from './crawler';
import { crawl } from './crawler';

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'stopped';

export type Job = {
  id: string;
  status: JobStatus;
  options: CrawlOptions;
  progress?: CrawlProgress;
  result?: CrawlOutput;
  error?: string;
  createdAt: number;
  updatedAt: number;
};

class JobManager {
  private jobs = new Map<string, Job>();
  private stopFlags = new Map<string, boolean>();
  
  createJob(options: CrawlOptions): string {
    const id = this.generateId();
    const now = Date.now();
    
    const job: Job = {
      id,
      status: 'queued',
      options: {
        ...options,
        onProgress: (progress) => {
          this.updateProgress(id, progress);
        },
        onStop: () => {
          return this.stopFlags.get(id) === true;
        },
      },
      createdAt: now,
      updatedAt: now,
    };
    
    this.jobs.set(id, job);
    console.log(`[JobManager] Job created: ${id}, Total jobs: ${this.jobs.size}`);
    return id;
  }
  
  async startJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) {
      console.error(`[JobManager] startJob failed: Job ${jobId} not found, Total jobs: ${this.jobs.size}`);
      throw new Error(`Job not found: ${jobId}`);
    }
    
    if (job.status !== 'queued') {
      console.error(`[JobManager] startJob failed: Job ${jobId} status is ${job.status}, expected 'queued'`);
      throw new Error(`Job not queued: ${jobId}, current status: ${job.status}`);
    }
    
    console.log(`[JobManager] Starting job: ${jobId}, URL: ${job.options.url}`);
    job.status = 'running';
    job.updatedAt = Date.now();
    this.stopFlags.set(jobId, false);
    
    // 非同期でクロール開始
    console.error(`[JobManager] ===== CALLING CRAWL() =====`);
    console.error(`[JobManager] Calling crawl() for job ${jobId}, options:`, JSON.stringify({ url: job.options.url, maxPages: job.options.maxPages, maxDepth: job.options.maxDepth }));
    crawl(job.options)
      .then((result) => {
        console.log(`[JobManager] Crawl finished for ${jobId}, result.pages.length: ${result.pages?.length || 0}`);
        const updatedJob = this.jobs.get(jobId);
        if (updatedJob && !this.stopFlags.get(jobId)) {
          updatedJob.status = 'completed';
          updatedJob.result = result;
          updatedJob.updatedAt = Date.now();
          console.log(`[JobManager] Job completed: ${jobId}, Pages: ${result.pages?.length || 0}, Errors: ${result.errors?.length || 0}`);
        } else {
          console.log(`[JobManager] Job ${jobId} was stopped or not found during completion`);
        }
      })
      .catch((error) => {
        console.error(`[JobManager] Crawl error for ${jobId}:`, error);
        const updatedJob = this.jobs.get(jobId);
        if (updatedJob) {
          updatedJob.status = 'failed';
          updatedJob.error = error.message || 'Unknown error';
          updatedJob.updatedAt = Date.now();
          console.error(`[JobManager] Job failed: ${jobId}, Error: ${error.message}`);
        } else {
          console.error(`[JobManager] Job ${jobId} not found when handling error: ${error.message}`);
        }
      });
  }
  
  getJob(jobId: string): Job | undefined {
    return this.jobs.get(jobId);
  }
  
  // デバッグ用：全ジョブIDのリストを取得
  getAllJobIds(): string[] {
    return Array.from(this.jobs.keys());
  }
  
  // デバッグ用：ジョブ数を取得
  getJobCount(): number {
    return this.jobs.size;
  }
  
  updateProgress(jobId: string, progress: CrawlProgress): void {
    const job = this.jobs.get(jobId);
    if (job) {
      job.progress = progress;
      job.updatedAt = Date.now();
    }
  }
  
  stopJob(jobId: string): void {
    this.stopFlags.set(jobId, true);
    const job = this.jobs.get(jobId);
    if (job && job.status === 'running') {
      job.status = 'stopped';
      job.updatedAt = Date.now();
    }
  }
  
  deleteJob(jobId: string): void {
    this.jobs.delete(jobId);
    this.stopFlags.delete(jobId);
  }
  
  private generateId(): string {
    return `job_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  }
  
  // 古いジョブのクリーンアップ（1時間以上前）
  cleanup(): void {
    const now = Date.now();
    const oneHour = 60 * 60 * 1000;
    
    for (const [id, job] of this.jobs.entries()) {
      if (now - job.updatedAt > oneHour) {
        this.deleteJob(id);
      }
    }
  }
}

// グローバルオブジェクトを使用して、ホットリロード後も状態を保持
// Next.jsの開発環境でモジュールが再読み込みされても、グローバルオブジェクトは保持される
declare global {
  // eslint-disable-next-line no-var
  var __jobManager: JobManager | undefined;
  // eslint-disable-next-line no-var
  var __cleanupInterval: NodeJS.Timeout | undefined;
}

// シングルトンインスタンス（グローバルオブジェクトに保存）
export const jobManager = (() => {
  if (typeof globalThis !== 'undefined') {
    // Node.js環境（サーバー側）
    if (!globalThis.__jobManager) {
      globalThis.__jobManager = new JobManager();
      console.log('[JobManager] New instance created in global scope');
    } else {
      console.log('[JobManager] Using existing instance from global scope');
    }
    return globalThis.__jobManager;
  }
  // フォールバック（通常は到達しない）
  return new JobManager();
})();

// 定期的なクリーンアップ（30分ごと）
if (typeof setInterval !== 'undefined' && typeof globalThis !== 'undefined') {
  // 既存のインターバルがない場合のみ設定
  if (!globalThis.__cleanupInterval) {
    globalThis.__cleanupInterval = setInterval(() => {
      jobManager.cleanup();
    }, 30 * 60 * 1000);
  }
}

