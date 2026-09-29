import {worker} from './core.js';
import {checkConnector} from './connectors.js';
import {managedConnectorStatus,managedConnectorRequest} from './connector-canary-manager.js';

/** Fresh owner metadata probes; configuration never proves a worker connection. */
export async function connectionStatus(config,name,options={}) {
 const selected=worker(config,name);
 let managed;
 if(options.connectorRoot!==undefined){
  managed={status:'unavailable',transport:'dedicated-client',hermesIntegrated:false,writeEnabled:false,next:'Git writes require separate confined execution'};
  let status;
  try{status=await (options.managerStatus??managedConnectorStatus)(options.connectorRoot);}catch{/* Private paths and supervisor errors never leave this summary. */}
  if(status!==undefined){
   if(status?.worker!==name)throw Error('Managed connector worker mismatch');
   try{
    const result=await (options.managerRequest??managedConnectorRequest)(options.connectorRoot,'github-check');
    if(result?.worker===name&&result.repository==='zenascapetown-code/tervory-'+name&&result.connector==='github'&&result.status==='target-read-verified'&&result.metadataRead===true&&result.credentialScope==='server-enforced single repository')managed.status='read-verified';
   }catch{/* A failed live probe remains unavailable, without upstream diagnostics. */}
  }
 }
 const probes=await Promise.allSettled(['vps','github',...(selected.cloudflare?.accountId&&selected.cloudflare?.script?['cloudflare']:[])].map(async connector=>({connector,value:await checkConnector(connector,config,name,options)})));
 const observations=new Map();
 for(let i=0;i<probes.length;i++) {
  const connector=['vps','github','cloudflare'][i],probe=probes[i];
  const value=probe.status==='fulfilled'?probe.value.value:null;
  const verified=value?.worker===name&&value?.connector===connector&&(connector==='github'?value.status==='target-read-verified'&&value.metadataRead===true&&value.credentialScope==='server-enforced single repository':value.status==='verified');
  observations.set(connector,{status:verified?'verified':'unavailable',evidence:verified?({vps:'container-running',github:'repository-metadata-read',cloudflare:'script-read'})[connector]:'check-not-confirmed'});
 }
 const unresolved=next=>({status:'not-verified',next});
 const seats=(config.tank?.seats??[]).filter(s=>s.enabled&&s.workers?.includes(name));
 const skalaDir=config.skalaRoot||config.skillsRoot;
 return {worker:name,checkedAt:new Date().toISOString(),connections:[
  {connection:'vps',owner:observations.get('vps'),worker:unresolved('verify live runtime confinement')},
  {connection:'github',owner:observations.get('github'),worker:managed??unresolved('verify installed private transport and confined Git execution'),writeTested:false},
  {connection:'cloudflare',owner:observations.get('cloudflare')??{status:'not-configured',evidence:'no-selected-worker-target'},worker:unresolved('install scoped worker deployment boundary'),deploymentTested:false},
  {connection:'browser',owner:{status:'not-probed',evidence:'no-session-opened'},worker:unresolved('use connectors snapshot for current private browser health; Jobs provides isolated task execution')},
  {connection:'model-routing',owner:{status:seats.length?'configured':'not-configured',enabledSeats:seats.length,inferenceTested:false},worker:unresolved('verify provider execution and scoped routing')},
  {connection:'skala',owner:{status:skalaDir?'configured':'not-configured'},worker:unresolved('migrate competing teaching consumers and verify private assignment')}
 ],dispatchAllowed:false};
}
