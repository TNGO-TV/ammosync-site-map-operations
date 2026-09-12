import { readFile,stat,realpath,writeFile } from 'node:fs/promises';
import { resolve,relative,isAbsolute } from 'node:path';
import { hash,reviewHandover } from './handover-review.mjs';
async function bounded(path,max){if((await stat(path)).size>max)throw new Error('INPUT_TOO_LARGE');const bytes=await readFile(path);if(bytes.length>max)throw new Error('INPUT_TOO_LARGE');return bytes;}
try{
 const [packagePath,contextPath,output,...extra]=process.argv.slice(2);
 if(!packagePath||!contextPath||!output||extra.length)throw new Error('Usage: node scripts/dealer-map/review-handover.mjs PACKAGE TRUSTED_CONTEXT NEW_PRIVATE_REPORT');
 const bytes=await bounded(packagePath,256*1024),context=JSON.parse((await bounded(contextPath,2*1024*1024)).toString('utf8'));
 const root=await realpath(context.evidenceRoot),verified=[];
 if(!Array.isArray(context.evidenceFiles)||context.evidenceFiles.length>200)throw new Error('INVALID_EVIDENCE_MANIFEST');
 for(const entry of context.evidenceFiles){
  const file=await realpath(resolve(root,entry.file)),rel=relative(root,file);
  if(rel==='..'||rel.startsWith('../')||isAbsolute(rel))throw new Error('EVIDENCE_OUTSIDE_ROOT');
  verified.push({url:entry.url,sha256:hash(await bounded(file,8*1024*1024))});
 }
 // Ignore any claimed evidence hashes in context; derive them from original bytes.
 const report=reviewHandover(bytes,{...context,evidence:verified});
 await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify({mode:report.mode,...report.summary}));
}catch(e){console.error(e.message);process.exitCode=1;}
