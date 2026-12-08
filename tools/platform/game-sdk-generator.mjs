import {createHash} from 'node:crypto';
import {constants} from 'node:fs';
import {lstat,open,readFile,mkdir,realpath,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {integrationSpec} from './game-integrations.mjs';

const SDK_ROOT=fileURLToPath(new URL('../../sdk/godot/',import.meta.url));
const ADDON=['cloud_transfer.gd','game_integration.gd','plugin.cfg','plugin.gd','sysone.gd','transport.gd'];
const EOS=['eosOwnership','eosProductId','sandboxId','deploymentId','clientId'];
const own=(o,k)=>Object.hasOwn(o,k);
const hash=b=>createHash('sha256').update(b).digest('hex');
export function buildConfig(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Expected game configuration object');
 const fields=['product','mode','provider'];
 if(input.provider!=='none')fields.push('protocol','maxPlayers');
 if(input.provider==='eos')fields.push(...EOS);
 if(Object.keys(input).length!==fields.length||fields.some(k=>!own(input,k)))throw Error('Unexpected or missing build fields');
 const v=integrationSpec({...input,base:0,legacyBase:0,developerType:'sysone',developerName:'SysOne',enabled:false});
 const config={};
 for(const k of fields)config[k]=v[k];
 return config;
}
export function renderConfig(input){
 const c=buildConfig(input);
 // The validator restricts all interpolated strings to ASCII identifiers/enums.
 const literal=JSON.stringify(c,null,2);
 return '# Generated SysOne build configuration. Public identifiers only.\nextends RefCounted\n\nconst PRODUCT := '+JSON.stringify(c.product)+'\nconst MODE := '+JSON.stringify(c.mode)+'\nconst PROVIDER := '+JSON.stringify(c.provider)+'\nconst BUILD_CONFIG := '+literal+'\nconst HAS_MULTIPLAYER := '+String(c.provider!=='none')+'\n';
}
async function readConfig(file){
 const st=await lstat(file);
 if(!st.isFile()||st.size<1||st.size>16384)throw Error('Invalid configuration file');
 const f=await open(file,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
 try{
  const data=Buffer.alloc(st.size+1);
  let offset=0;
  while(offset<data.length){const {bytesRead}=await f.read(data,offset,data.length-offset,offset);if(!bytesRead)break;offset+=bytesRead;}
  const after=await f.stat();
  if(offset!==st.size||after.size!==st.size||after.dev!==st.dev||after.ino!==st.ino||after.mtimeMs!==st.mtimeMs)throw Error('Configuration changed');
  return JSON.parse(data.subarray(0,offset).toString('utf8'));
 }finally{await f.close();}
}
export async function generateKit(input,output){
 const config=buildConfig(input);
 const files=new Map();
 for(const name of ADDON){
  const file=path.join(SDK_ROOT,'addons','sysone',name),st=await lstat(file);
  if(!st.isFile()||st.size>1024*1024)throw Error('Invalid SDK source');
  files.set('addons/sysone/'+name,await readFile(file));
 }
 files.set('sysone_game/build_config.gd',Buffer.from(renderConfig(config)));
 files.set('build-config.json',Buffer.from(JSON.stringify(config,null,2)+'\n'));
 files.set('README.md',Buffer.from(
  '# SysOne per-game kit\n\nProduct: '+config.product+'\nMode: '+config.mode+'\nProvider: '+config.provider+
  '\n\nCopy addons/sysone and sysone_game into your game after reviewing existing files. Enable SysOne SDK plugin or register its autoload. Do not replace project.godot.\n'+
  'Read a fresh SysOne.read_game_integration() snapshot before each multiplayer start/join and check SysOne.matches_multiplayer_build(snapshot, config.BUILD_CONFIG). For provider none, skip the multiplayer call. See SDK-REFERENCE.md.\n'+
  'This is public build metadata and the common runtime adapter, not an EOS SDK binary, provider login, license, entitlement, publication approval or transport. Install your own provider SDK separately. Never add provider secrets to this configuration.\n'));
 files.set('SDK-REFERENCE.md',await readFile(path.join(SDK_ROOT,'README.md')));
 const manifest={schema:1,scope:'local_generated_game_kit',product:config.product,provider:config.provider,publicationApproved:false,files:[...files].map(([name,data])=>({path:name,bytes:data.length,sha256:hash(data)}))};
 files.set('kit-manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
 const absolute=path.resolve(output),parent=await realpath(path.dirname(absolute)),target=path.join(parent,path.basename(absolute));
 // Never overwrite a game directory, existing kit or symlink. New folder only.
 await mkdir(target,{recursive:false,mode:0o700});
 for(const [name,data] of files){
  const dest=path.join(target,...name.split('/'));
  await mkdir(path.dirname(dest),{recursive:true});
  await writeFile(dest,data,{flag:'wx',mode:0o600});
 }
 return manifest;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [action,input,output,...extra]=process.argv.slice(2);
 if(action!=='generate'||!input||!output||extra.length)throw Error('generate PUBLIC_CONFIG_JSON NEW_OUTPUT_DIRECTORY');
 const m=await generateKit(await readConfig(input),output);
 console.log(JSON.stringify({product:m.product,provider:m.provider,files:m.files.length,scope:m.scope,publicationApproved:false}));
}
