#!/usr/bin/env node
// Private read-only observer. The separate collector owns all processing.
import {createServer} from 'node:http';
import {join,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {collectorProcessStatus, observerSnapshot, verifyActivation} from './market-lab-service-gate.mjs';
const repo=process.env.MARKET_LAB_REPO,data=process.env.MARKET_LAB_DATA;
if(!isAbsolute(repo??'')||!isAbsolute(data??''))throw new Error('ABSOLUTE_MARKET_LAB_PATHS_REQUIRED');
const port=Number(process.env.MARKET_LAB_HEALTH_PORT??8792);
if(!Number.isInteger(port)||port<0||port>65535)throw new Error('INVALID_LOOPBACK_PORT');
const {readCloudStatus}=await import(pathToFileURL(join(repo,'src/local/cloud-status.js')));
const {readPrivateJson}=await import(pathToFileURL(join(repo,'src/local/cloud-runtime.js')));
const config=readPrivateJson(join(data,'config.json'));
if(!['staging','service'].includes(config.mode))throw new Error('MARKET_LAB_OBSERVER_MODE_INVALID');
const activation=config.mode==='service'?await verifyActivation():null;
const instanceId=randomUUID(),startedAt=new Date().toISOString();
const snapshot=()=>{
  const status=readCloudStatus(data);
  const collector=activation?collectorProcessStatus(activation,status.scheduler.workerHeartbeatAt):{active:false,reason:null};
  return observerSnapshot(status,collector,{instanceId,startedAt});
};
snapshot();
const server=createServer((req,res)=>{
  res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');
  if(req.method!=='GET'){res.writeHead(405);res.end(JSON.stringify({error:'READ_ONLY_ENDPOINT'}));return;}
  if(!['/health','/ready'].includes(req.url)){res.writeHead(404);res.end(JSON.stringify({error:'NOT_FOUND'}));return;}
  try{const health=snapshot();res.writeHead(req.url==='/ready'&&!health.fullEngineReady?503:200);res.end(JSON.stringify(health));}
  catch(error){res.writeHead(503);res.end(JSON.stringify({processHealthy:true,databaseReadable:false,collectorActive:false,fullEngineReady:false,error:'RETAINED_STATE_UNAVAILABLE'}));}
});
server.listen(port,'127.0.0.1',()=>console.log(JSON.stringify({listening:server.address(),instanceId,collectorActive:false})));
const stop=()=>server.close(()=>process.exit(0));
process.once('SIGTERM',stop);process.once('SIGINT',stop);
