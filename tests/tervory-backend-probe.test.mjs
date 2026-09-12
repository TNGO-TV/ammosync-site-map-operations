import test from 'node:test';
import assert from 'node:assert/strict';
import {probeTervoryBackend} from '../lib/tervory/backend-probe.ts';
const env={TERVORY_ENGINE_ORIGIN:'https://tervory-api.ammosync.co.za',TERVORY_ENGINE_API_TOKEN:'T'.repeat(43)};
test('website probe requires real authentication guard and valid authenticated engine health',async()=>{
 let calls=0;
 const response=await probeTervoryBackend(env,async(url,options)=>{
  assert.equal(url,env.TERVORY_ENGINE_ORIGIN+'/v1/health');assert.equal(options.redirect,'manual');calls++;
  if(calls===1){assert.equal(options.headers,undefined);return new Response('',{status:401});}
  assert.equal(options.headers.authorization,'Bearer '+env.TERVORY_ENGINE_API_TOKEN);
  return Response.json({status:'STANDBY',writerActive:false});
 });
 assert.equal(response.status,200);assert.equal(calls,2);
 const value=await response.json();assert.equal(value.status,'SITE_BACKEND_CONNECTIVITY_VERIFIED');assert.equal(value.cloudWriteAuthorityChanged,false);
 assert.doesNotMatch(JSON.stringify(value),new RegExp(env.TERVORY_ENGINE_API_TOKEN));
});
test('probe refuses insecure origins, exposed engines and invalid or oversized replies',async()=>{
 assert.equal((await probeTervoryBackend({...env,TERVORY_ENGINE_ORIGIN:'http://example.test'},()=>assert.fail())).status,503);
 assert.equal((await probeTervoryBackend(env,async()=>Response.json({status:'READY'}))).status,503);
 for(const response of [new Response('x'.repeat(4097)),Response.json({status:'UNKNOWN'}),new Response('failure',{status:503})]){
  let calls=0;const result=await probeTervoryBackend(env,async()=>++calls===1?new Response(null,{status:401}):response);
  assert.equal(result.status,503);
 }
});
test('private probe identifies the failed stage without exposing credentials',async()=>{
 const response=await probeTervoryBackend(env,async()=>{throw new Error('Transport failed with '+env.TERVORY_ENGINE_API_TOKEN);});
 const body=await response.json();
 assert.equal(response.status,503);assert.equal(body.stage,'anonymous-fetch');
 assert.equal(body.error,'Transport failed with [REDACTED]');
});
test('probe refuses redirects from both anonymous and authenticated health',async()=>{
 for(const redirectCall of [1,2]){
  let calls=0;
  const response=await probeTervoryBackend(env,async(url,init)=>{
   calls++;assert.equal(init.redirect,'manual');
   return calls===redirectCall?new Response(null,{status:302,headers:{location:'https://other.example.test'}}):new Response(null,{status:401});
  });
  assert.equal(response.status,503);assert.equal(calls,redirectCall);
 }
});
