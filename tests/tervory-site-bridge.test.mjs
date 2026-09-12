import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {dispatchTervorySiteRequest,tervoryWriteAuthority} from '../lib/tervory/site-write-authority.ts';
import {createTervorySiteBridge} from '../lib/tervory/site-bridge-core.ts';
import {TervoryHttpError} from '../lib/tervory/error.ts';
import {handleTervoryCloudRequest} from '../lib/tervory/cloud-worker.ts';

const site='https://ammosync.co.za',engine='https://engine.example.test';
const owner={id:'preserved-owner-id',email:'owner@example.test',displayName:'Owner'};
const options={writeAuthority:'VPS',siteOrigin:site,engineOrigin:engine,apiToken:'T'.repeat(43),expectedOwnerId:owner.id,requireOwner:async()=>owner};
const request=(path='/overview',init={})=>new Request(site+'/api/tervory'+path,init);

test('CLOUD is the sole legacy fallback; FROZEN and invalid authority never fetch',async()=>{
  for(const writeAuthority of [undefined,'CLOUD'])assert.equal(await dispatchTervorySiteRequest(request(),{...options,writeAuthority}),null);
  for(const writeAuthority of ['FROZEN','',null,'vps','INVALID']) {
    const response=await dispatchTervorySiteRequest(request(),{...options,writeAuthority,fetcher:async()=>assert.fail('must not fetch')});
    assert.equal(response.status,503);
  }
  assert.equal(tervoryWriteAuthority(undefined),'CLOUD');
});

test('VPS is fixed-origin, credential isolated and honest about heartbeat',async()=>{
  let called=0;
  const response=await dispatchTervorySiteRequest(request('/overview',{headers:{cookie:'private-cookie',authorization:'attacker-token'}}),{
    ...options,fetcher:async(url,init)=>{
      called++;assert.equal(url,engine+'/v1/overview');assert.equal(init.redirect,'manual');
      assert.equal(init.headers.get('authorization'),'Bearer '+options.apiToken);
      assert.equal(init.headers.has('cookie'),false);assert.equal(init.headers.has('origin'),false);
      return Response.json({owner:{displayName:'Configured service owner'},sources:[],cloudWorker:{enabled:true}},{headers:{'set-cookie':'never-forward'}});
    },
  });
  assert.equal(called,1);assert.equal(response.status,200);assert.equal(response.headers.has('set-cookie'),false);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  const value=await response.json();assert.deepEqual(value.owner,{displayName:owner.displayName});
  assert.equal(value.cloudWorker,undefined);assert.deepEqual(value.processingRuntime,{writeAuthority:'VPS',heartbeatVerified:false});
});

test('misconfiguration and engine failure return errors with no cloud fallback',async()=>{
  for(const changes of [{apiToken:undefined},{expectedOwnerId:undefined},{engineOrigin:'http://127.0.0.1:8787'},{engineOrigin:engine+'/override'},{engineOrigin:'https://user:password@engine.example.test'}]) {
    const response=await dispatchTervorySiteRequest(request(),{...options,...changes,fetcher:async()=>assert.fail('must not fetch')});
    assert.equal(response.status,503);
  }
  const failed=await dispatchTervorySiteRequest(request(),{...options,fetcher:async()=>{throw new Error('transport failed');}});
  assert.equal(failed.status,503);
  const unavailable=await dispatchTervorySiteRequest(request(),{...options,fetcher:async()=>Response.json({code:'ENGINE_UNAVAILABLE'},{status:503})});
  assert.equal(unavailable.status,503);assert.equal((await unavailable.json()).code,'ENGINE_UNAVAILABLE');
});

test('backend redirects are never followed or returned to the browser',async()=>{
  for(const status of [301,302,303,307,308]) {
    let calls=0;
    const response=await dispatchTervorySiteRequest(request(),{...options,fetcher:async(url,init)=>{
      calls++;assert.equal(url,engine+'/v1/overview');assert.equal(init.redirect,'manual');
      return new Response(null,{status,headers:{location:'https://other.example.test/receive'}});
    }});
    assert.equal(calls,1);assert.equal(response.status,502);
    assert.equal(response.headers.has('location'),false);
    assert.equal((await response.json()).code,'TERVORY_BACKEND_REDIRECT_BLOCKED');
  }
});

test('owner identity and CSRF remain enforced before forwarding',async()=>{
  for(const [requireOwner,status] of [[async()=>null,401],[async()=>({...owner,id:'other-owner'}),403],[async()=>{throw new TervoryHttpError(403,'TERVORY_OWNER_REQUIRED','Owner required');},403]]) {
    const response=await dispatchTervorySiteRequest(request(),{...options,requireOwner,fetcher:async()=>assert.fail('must not fetch')});assert.equal(response.status,status);
  }
  for(const origin of [undefined,'https://attacker.example.test']) {
    const response=await dispatchTervorySiteRequest(request('/reconciliations',{method:'POST',headers:{...(origin?{origin}:{}),'content-type':'application/json'},body:'{}'}),{...options,fetcher:async()=>assert.fail('must not fetch')});assert.equal(response.status,403);
  }
});

test('all current route families proxy to the engine and new engine APIs stay closed',async()=>{
  const paths=[['GET','/registry?state=NV'],['GET','/source-files/12345678/original'],['POST','/source-files'],['POST','/reconciliations'],['POST','/licenses/12345678/enrichment'],['POST','/enrichment/12345678'],['POST','/jobs/12345678/process']];
  for(const [method,path] of paths) {
    const response=await dispatchTervorySiteRequest(request(path,{method,headers:method==='POST'?{origin:site,'content-type':'application/json'}:undefined,...(method==='POST'?{body:'{}'}:{})}),{...options,fetcher:async(url)=>{assert.equal(url,engine+'/v1'+path);return Response.json({ok:true});}});assert.equal(response.status,200);
  }
  const blocked=await dispatchTervorySiteRequest(request('/research'),{...options,fetcher:async()=>assert.fail('must not fetch')});assert.equal(blocked.status,404);
});

test('body limit applies to actual bytes even without advertised length',async()=>{
  const response=await dispatchTervorySiteRequest(request('/reconciliations',{method:'POST',headers:{origin:site,'content-type':'application/json'},body:'x'.repeat(32769)}),{...options,fetcher:async()=>assert.fail('must not fetch')});assert.equal(response.status,413);
});

test('deadline remains active after response headers and explicit loopback test works',async()=>{
  const response=await dispatchTervorySiteRequest(request(),{...options,timeoutMilliseconds:10,fetcher:async()=>new Response(new ReadableStream({start(){}}))});assert.equal(response.status,503);
  const local=createTervorySiteBridge({...options,siteOrigin:'http://127.0.0.1:8790',engineOrigin:'http://127.0.0.1:8791',allowLoopbackForTests:true,fetcher:async()=>Response.json({sources:[]})});
  assert.equal((await local(new Request('http://127.0.0.1:8790/api/tervory/overview'))).status,200);
});

test('cloud-worker fences both GET and POST before every database access',async()=>{
  const db={prepare(){assert.fail('fenced cloud-worker must not read or write D1');}};
  for(const authority of ['VPS','FROZEN','',null,'invalid'])for(const method of ['GET','POST']) {
    const response=await handleTervoryCloudRequest(new Request(site+'/api/tervory/cloud-worker',{method,headers:{authorization:'Bearer '+'C'.repeat(43)}}),{DB:db,RESEARCH_EVIDENCE:{},TERVORY_CLOUD_WORKER_TOKEN:'C'.repeat(43),TERVORY_CLOUD_WORKER_ENABLED:'ENABLED',TERVORY_WRITE_AUTHORITY:authority});
    assert.equal(response.status,503);assert.equal((await response.json()).code,'TERVORY_CLOUD_WRITER_FENCED');
  }
});

test('each existing Site handler dispatches before its former work',()=>{
  const files = [
    'enrichment/[factId]', 'jobs/[jobId]/process', 'licenses/[licenseId]/enrichment',
    'overview', 'reconciliations', 'registry', 'source-files/[sourceFileId]/original', 'source-files',
  ];
  for (const file of files) {
    const source=readFileSync(new URL('../app/api/tervory/'+file+'/route.ts',import.meta.url),'utf8');
    assert.match(source,/try \{\s*const proxied = await maybeProxyTervoryRequest\(request\);\s*if \(proxied\) return proxied;/);
  }
});
