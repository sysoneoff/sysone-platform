import {createHash} from 'node:crypto';
import {lstat,realpath,readdir,open,writeFile} from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {integrationSpec} from './game-integrations.mjs';
import {directSpec,DIRECT_FILE,DIRECT_TOTAL,DIRECT_RUNTIME} from './distribution.mjs';

const MAX_JSON=1500000, MAX_FILES=4096, MAX_ENTRIES=8192;
function exact(value,fields){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!==fields.slice().sort().join(','))throw Error('Invalid submission fields');
}
export function submissionSpec(input){
 exact(input,['schema','product','version','entry','distribution','integration']);
 if(input.schema!==1||typeof input.product!=='string'||! /^[A-Za-z0-9][\w-]{0,95}$/.test(input.product)||typeof input.version!=='string'||! /^[A-Za-z0-9][\w.-]{0,63}$/.test(input.version)||typeof input.entry!=='string'||!input.entry.endsWith('.exe'))throw Error('Invalid submission identity');
 const i=input.integration;
 const fields=['developerName','mode','provider'];
 if(i?.provider!=='none')fields.push('protocol','maxPlayers');
 if(i?.provider==='eos')fields.push('eosOwnership','eosProductId','sandboxId','deploymentId','clientId');
 exact(i,fields);
 const v=integrationSpec({...i,product:input.product,developerType:'external',base:0,legacyBase:0,enabled:false});
 const integration={developerName:v.developerName,mode:v.mode,provider:v.provider};
 for(const key of fields.slice(3))integration[key]=v[key];
 const d=directSpec(input.distribution);
 const distribution=d.provider==='github-releases'?{provider:d.provider,repositories:[...d.repositories]}:{provider:d.provider,origins:[...d.origins]};
 return {schema:1,product:input.product,version:input.version,entry:input.entry,distribution,integration};
}
async function regularJson(file){
 const stat=await lstat(file);
 if(!stat.isFile()||stat.size<1||stat.size>MAX_JSON)throw Error('Invalid JSON input');
 const handle=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
 try{const info=await handle.stat();if(!info.isFile()||info.size!==stat.size)throw Error('JSON changed');const data=Buffer.alloc(info.size+1);const {bytesRead}=await handle.read(data,0,data.length,0);if(bytesRead!==info.size)throw Error('JSON changed');return JSON.parse(data.subarray(0,bytesRead).toString('utf8'));}finally{await handle.close();}
}
export async function inspectBuild(source,input){
 const spec=submissionSpec(input);
 if(!(await lstat(source)).isDirectory())throw Error('Build must be a real directory');
 const root=await realpath(source), files=[], names=new Set();
 let bytes=0,entries=0;
 async function walk(current){
  for(const name of (await readdir(path.join(root,current))).sort()){
   const relative=path.posix.join(current,name);
   if(++entries>MAX_ENTRIES||! /^[\w][\w.-]{0,63}$/.test(name)||name.endsWith('.')||/^(con|nul|prn|aux|com\d|lpt\d)(\.|$)/i.test(name)||relative.length>180||names.has(relative.toLowerCase()))throw Error('Invalid or ambiguous build path');
   // Common credential/source-control artifacts do not belong in a distributable build.
   if(/(?:\.pem|\.p12|\.pfx|\.key|\.sysone-private\.json)$/i.test(name)||/^(?:\.env|\.git|id_rsa|id_ed25519)$/i.test(name))throw Error('Private material is not allowed in submission');
   names.add(relative.toLowerCase());
   const target=path.join(root,relative),st=await lstat(target);
   if(st.isDirectory()){await walk(relative);continue;}
   if(!st.isFile()||st.size>DIRECT_FILE||files.length>=MAX_FILES||bytes+st.size>DIRECT_TOTAL)throw Error('Invalid build file or size');
   const handle=await open(target,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
   const digest=createHash('sha256');let size=0;
   try{
    const before=await handle.stat();
    if(!before.isFile()||before.dev!==st.dev||before.ino!==st.ino||before.size!==st.size)throw Error('Build changed');
    for await(const block of handle.createReadStream({highWaterMark:1024*1024,autoClose:false})){
     size+=block.length;if(size>st.size)throw Error('Build changed');digest.update(block);
    }
    const after=await handle.stat();
    if(size!==st.size||after.size!==st.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw Error('Build changed');
   }finally{await handle.close();}
   bytes+=size;files.push({path:relative,bytes:size,sha256:digest.digest('hex')});
  }
 }
 await walk('');
 if(!files.some(f=>f.path===spec.entry&&f.bytes>0))throw Error('Missing Windows entry');
 const report={schema:1,scope:'unsigned_external_submission',runtime:DIRECT_RUNTIME,spec,bytes,files};
 if(Buffer.byteLength(JSON.stringify(report))>MAX_JSON)throw Error('Submission inventory too large');
 return report;
}
export async function verifySubmission(source,report){
 exact(report,['schema','scope','runtime','spec','bytes','files']);
 const fresh=await inspectBuild(source,report.spec);
 // Reconstruct the deterministic report; developer-supplied hashes are not trusted.
 if(JSON.stringify(fresh)!==JSON.stringify(report))throw Error('Submission inventory mismatch');
 return fresh;
}
async function cli(){
 const [action,source,file,output,...extra]=process.argv.slice(2);
 if(extra.length||!source||!file)throw Error('prepare BUILD REQUEST_JSON REPORT_JSON | verify BUILD REPORT_JSON');
 if(action==='prepare'&&output){
  const root=await realpath(source),out=path.resolve(output),parent=await realpath(path.dirname(out)),target=path.join(parent,path.basename(out));
  if(target===root||target.startsWith(root+path.sep))throw Error('Report must be outside build');
  const report=await inspectBuild(source,await regularJson(file));
  await writeFile(target,JSON.stringify(report),{flag:'wx',mode:0o600});
  console.log(JSON.stringify({product:report.spec.product,version:report.spec.version,files:report.files.length,bytes:report.bytes,scope:report.scope}));
 }else if(action==='verify'&&!output){
  const report=await verifySubmission(source,await regularJson(file));
  console.log(JSON.stringify({product:report.spec.product,version:report.spec.version,files:report.files.length,bytes:report.bytes,scope:'local_inventory_match',publicationApproved:false}));
 }else throw Error('prepare BUILD REQUEST_JSON REPORT_JSON | verify BUILD REPORT_JSON');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await cli();
