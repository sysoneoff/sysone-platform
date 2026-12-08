import {inspectDistribution,pemTrust} from './distribution-inspect.mjs';
import {randomBytes} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {pack} from './sign-package.mjs';
import {DIRECT_RUNTIME, directSpec, selectTarget} from './distribution.mjs';
import {readFile, readdir, mkdir, lstat, realpath} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
const [action,...args]=process.argv.slice(2);
const gh=(args)=>execFileSync('gh',args,{stdio:['ignore','pipe','inherit'],encoding:'utf8'}).trim();
if(action==='plan'){
 const [source,policyFile]=args;if(!policyFile)throw Error('plan SOURCE POLICY_JSON');
 async function bytes(dir){let count=0;for(const name of await readdir(dir)){const file=path.join(dir,name),stat=await lstat(file);if(stat.isDirectory())count+=await bytes(file);else if(stat.isFile())count+=stat.size;else throw Error('Only regular files and directories allowed');}return count;}
 const total=await bytes(await realpath(source)),policy=JSON.parse(await readFile(policyFile,'utf8'));
 const selected=selectTarget(total,policy);
 console.log(JSON.stringify(selected||{bytes:total,action:'new_repository_required'},null,2));
}else if(action==='prepare-encrypted'){
 const [product,version,entry,source,output,keyFile,privateRegistration,...repositories]=args;
 if(!privateRegistration||!repositories.length)throw Error('prepare-encrypted PRODUCT VERSION ENTRY SOURCE OUTPUT PRIVATE_PEM PRIVATE_REGISTRATION_JSON OWNER/REPO [MIRROR...]');
 const src=await realpath(source),outputPath=path.resolve(output),out=path.join(await realpath(path.dirname(outputPath)),path.basename(outputPath)),registration=path.resolve(privateRegistration),parent=await realpath(path.dirname(registration)),privateFile=path.join(parent,path.basename(registration));
 if(!privateFile.endsWith('.sysone-private.json'))throw Error('Private registration must end in .sysone-private.json');
 if(out===src||out.startsWith(src+path.sep)||privateFile===out||privateFile.startsWith(out+path.sep)||privateFile===src||privateFile.startsWith(src+path.sep))throw Error('Private registration must be outside source and output');
 await mkdir(out,{recursive:false});const key=randomBytes(64);
 try{const envelope=await pack({product,version,entry,source:src,output:out,key:await readFile(keyFile),runtime:DIRECT_RUNTIME,distribution:directSpec({provider:'github-releases',repositories}),encryptionKey:key});await writeFile(privateFile,JSON.stringify({...envelope,contentKey:key.toString('hex')}),{mode:0o600,flag:'wx'});console.log('Encrypted objects prepared. Keep private registration file offline; never upload it to GitHub.');}finally{key.fill(0);}
}else if(action==='prepare-https'){
 const [product,version,entry,source,output,keyFile,...origins]=args;
 if(!keyFile||!origins.length)throw Error('prepare-https PRODUCT VERSION ENTRY SOURCE OUTPUT PRIVATE_PEM HTTPS_ORIGIN [MIRROR...]');
 const distribution=directSpec({provider:'https-objects',origins});
 const trust=JSON.parse(await readFile(new URL('../../release-trust/product-key.json',import.meta.url),'utf8'));
 const key=await readFile(keyFile),supplied=pemTrust(key);
 if(supplied.modulus!==trust.modulus||supplied.exponent!==trust.exponent)throw Error('Publisher key does not match pinned platform trust');
 const src=await realpath(source),target=path.resolve(output),out=path.join(await realpath(path.dirname(target)),path.basename(target));
 if(out===src||out.startsWith(src+path.sep))throw Error('Output must be outside the product folder');
 await mkdir(out,{recursive:false});
 await pack({product,version,entry,source:src,output:out,key,runtime:DIRECT_RUNTIME,distribution});
 await inspectDistribution(out,trust);
 console.log('HTTPS package prepared locally only. Not compatible with current public Launcher. No remote writes.');
}else if(action==='prepare'){
 const [product,version,entry,source,output,keyFile,...repositories]=args;
 if(!keyFile||!repositories.length)throw Error('prepare PRODUCT VERSION ENTRY SOURCE OUTPUT PRIVATE_PEM OWNER/REPO [MIRROR...]');
 const src=await realpath(source),out=path.resolve(output);
 if(out===src||out.startsWith(src+path.sep))throw Error('Output must be outside the product folder');
 await mkdir(out,{recursive:false});
 await pack({product,version,entry,source:src,output:out,key:await readFile(keyFile),runtime:DIRECT_RUNTIME,distribution:directSpec({provider:'github-releases',repositories})});
 console.log('Prepared. Upload before catalog publication: '+out);
}else if(action==='verify'){
 const [output,...extra]=args;
 if(!output||extra.length)throw Error('verify OUTPUT');
 const trust=JSON.parse(await readFile(new URL('../../release-trust/product-key.json',import.meta.url),'utf8'));
 const result=await inspectDistribution(output,trust);
 console.log(JSON.stringify(result.report,null,2));
 console.log('LOCAL DISTRIBUTION INTEGRITY: PASS — no remote writes');
}else if(action==='upload'){
 const [output,keyFile]=args;
 if(!keyFile)throw Error('upload OUTPUT PUBLIC_OR_PRIVATE_PEM');
 const trust=JSON.parse(await readFile(new URL('../../release-trust/product-key.json',import.meta.url),'utf8'));
 const supplied=pemTrust(await readFile(keyFile));
 if(supplied.modulus!==trust.modulus||supplied.exponent!==trust.exponent)throw Error('Publisher key does not match pinned platform trust');
 const {m,repositories,groups}=await inspectDistribution(output,trust);
 if(m.distribution.provider!=='github-releases')throw Error('HTTPS targets require operator-managed upload; no remote writes performed');
 const total=groups.size*repositories.length;let checked=0,published=0;
 const totalBytes=[...groups.values()].reduce((n,parts)=>n+[...parts.values()].reduce((a,b)=>a+b,0),0)*repositories.length;
 let completedBytes=0;const started=Date.now();
 const progress=()=>console.log('SYSONE_UPLOAD '+JSON.stringify({completedBytes,totalBytes,elapsedMs:Math.max(1,Date.now()-started)}));
 progress();
 console.log('Upload: '+total+' repository/tag groups.');
 for(const repo of repositories){
   const info=JSON.parse(gh(['repo','view',repo,'--json','visibility']));
   if(info.visibility!=='PUBLIC')throw Error('Direct distribution requires a public release repository: '+repo);
   for(const [tag,parts] of groups){
     if(parts.size>1000)throw Error('Release asset limit exceeded');
     let existing;try{existing=JSON.parse(gh(['release','view',tag,'--repo',repo,'--json','isDraft,assets']));}catch{}
     if(existing&&!existing.isDraft)throw Error('Published immutable tag already exists: '+repo+'/'+tag+'; choose a new version');
     if(!existing)gh(['release','create',tag,'--repo',repo,'--draft','--title',m.product+' '+m.version+' · '+tag.slice(-2),'--notes','Signed SysOne distribution parts.']);
     // Retry a draft by replacing its assets; never overwrite a published version.
     const names=[...parts.keys()];
     for(let i=0;i<names.length;i+=20){
       const batch=names.slice(i,i+20);
       gh(['release','upload',tag,...batch.map(n=>path.join(output,'objects',n)),'--repo',repo,'--clobber']);
       completedBytes+=batch.reduce((n,name)=>n+parts.get(name),0);progress();
     }
     const assets=JSON.parse(gh(['release','view',tag,'--repo',repo,'--json','assets'])).assets;
     for(const [name,size] of parts)if(!assets.some(a=>a.name===name&&a.size===size))throw Error('Remote asset missing or size mismatch: '+name);
     console.log('Verified groups: '+(++checked)+'/'+total+' · '+repo+'/'+tag);
   }
 }
 // Publish only once every selected storage target has all required parts.
 for(const repo of repositories)for(const tag of groups.keys()){gh(['release','edit',tag,'--repo',repo,'--draft=false']);console.log('Published groups: '+(++published)+'/'+total+' · '+repo+'/'+tag);}
 console.log('All selected release targets published. Register envelope.json in Owner Center.');
}else throw Error('Usage: plan | prepare | prepare-https | prepare-encrypted | verify | upload');
