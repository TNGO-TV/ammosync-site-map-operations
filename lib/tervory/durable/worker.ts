import type {D1Database,TervoryObjectStore,TervoryOwner} from "./ports.ts";
import {processTervorySourceJob} from "./source-service.ts";
import {TervoryHttpError} from "./error.ts";
import {checkedNow,processingPolicy,type ProcessingOptions} from "./job-control.ts";

export async function assertTervoryWorkerSchema(db:D1Database):Promise<void> {
  try {
    await db.prepare("SELECT batch_attempts,total_attempts,next_attempt_at FROM tervory_processing_jobs LIMIT 0").all();
    await db.prepare("SELECT job_id,lease_token,cursor_record,checked_at FROM tervory_job_write_guards LIMIT 0").all();
    await db.prepare("SELECT id,job_id,next_attempt_at FROM tervory_worker_events LIMIT 0").all();
    const guard=await db.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND name='tervory_job_write_guard'").first();
    if(!guard) throw new Error("Missing lease guard");
  } catch {
    throw new Error("TERVORY_WORKER_SCHEMA_REQUIRED: apply the complete durable-worker migration before starting");
  }
}

export type WorkerEvent = {type:string; jobId?:string; code?:string; processed?:number};
export type WorkerOptions = {
  signal?:AbortSignal; maxBatches?:number; processing?:ProcessingOptions;
  onEvent?:(event:WorkerEvent)=>void | Promise<void>;
};
export async function runTervoryWorkerCycle(db:D1Database,store:TervoryObjectStore,actor:TervoryOwner,options:WorkerOptions={}) {
  const maxBatches=options.maxBatches ?? 25;
  if (!Number.isSafeInteger(maxBatches) || maxBatches<1 || maxBatches>100) throw new Error("maxBatches must be 1..100");
  const policy=processingPolicy(options.processing);
  let processed=0, skipped=0, failed=0;
  for(let i=0;i<maxBatches && !options.signal?.aborted;i++) {
    const now=checkedNow(policy.now);
    const next=await db.prepare(`
      SELECT id FROM tervory_processing_jobs
      WHERE job_type='ATF_INGEST' AND status IN ('PENDING','RUNNING')
        AND next_attempt_at <= ? AND (lease_expires_at IS NULL OR lease_expires_at <= ?)
      ORDER BY updated_at,created_at,id LIMIT 1
    `).bind(now,now).first<{id:string}>();
    if(!next) break;
    try {
      const result=await processTervorySourceJob(db,store,actor,next.id,options.processing);
      if(result.job.status==="FAILED") {
        failed++;
        const code="lastErrorCode" in result.job ? String(result.job.lastErrorCode) : "TERVORY_PROCESSING_FAILED";
        await options.onEvent?.({type:"FAILED",jobId:next.id,code});
      } else {
        processed++;
        await options.onEvent?.({type:result.disposition,jobId:next.id});
      }
    } catch(error) {
      if(error instanceof TervoryHttpError && ["TERVORY_JOB_BUSY","TERVORY_JOB_LEASE_LOST"].includes(error.code)) {
        skipped++;
        await options.onEvent?.({type:"CONTENDED",jobId:next.id,code:error.code});
      } else {
        const state=await db.prepare("SELECT status,last_error_code AS lastErrorCode FROM tervory_processing_jobs WHERE id=?").bind(next.id).first<{status:string;lastErrorCode:string|null}>();
        if(state?.status!=="FAILED") throw error;
        failed++;
        await options.onEvent?.({type:"FAILED",jobId:next.id,code:state.lastErrorCode ?? "TERVORY_PROCESSING_FAILED"});
      }
    }
  }
  return {processed,skipped,failed,stopped:options.signal?.aborted ?? false};
}
function pause(ms:number,signal:AbortSignal):Promise<void> {
  if(signal.aborted) return Promise.resolve();
  return new Promise(resolve=>{
    const finish=()=>{clearTimeout(timer);signal.removeEventListener("abort",finish);resolve();};
    const timer=setTimeout(finish,ms);
    signal.addEventListener("abort",finish,{once:true});
  });
}
/** The host supplies durable adapters and a supervisor; this function never depends on a browser. */
export async function runTervoryWorker(db:D1Database,store:TervoryObjectStore,actor:TervoryOwner,
  options:WorkerOptions & {signal:AbortSignal;pollMilliseconds?:number}) {
  const poll=options.pollMilliseconds ?? 2000;
  if(!Number.isSafeInteger(poll)||poll<10||poll>60000) throw new Error("pollMilliseconds must be 10..60000");
  await assertTervoryWorkerSchema(db);
  let infrastructureFailures=0;
  while(!options.signal.aborted) {
    try {
      const result=await runTervoryWorkerCycle(db,store,actor,options);
      infrastructureFailures=0;
      if(result.processed>0 && !options.signal.aborted) continue;
    } catch {
      infrastructureFailures++;
      await options.onEvent?.({type:"WORKER_UNAVAILABLE",code:"ADAPTER_OR_WORKER_FAILURE"});
    }
    await pause(Math.min(300000,poll * 2 ** Math.min(infrastructureFailures,10)),options.signal);
  }
}
