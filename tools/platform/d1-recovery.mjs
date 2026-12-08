import {readFile, lstat, writeFile} from 'node:fs/promises';
import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';

const MAGIC=Buffer.from('SYSONE-D1-BACKUP-V1\n');
const MAX=128*1024*1024;
const tables=['users','sessions','products','orders','entitlements','so_ledger','so_topups','so_receipts','so_editions','project_one_design'];
const hash=b=>createHash('sha256').update(b).digest('hex');
async function boundedFile(path,max){
 const s=await lstat(path);
 if(!s.isFile()||s.size<1||s.size>max)throw Error('Invalid file or size limit exceeded');
 const data=await readFile(path);
 if(data.length!==s.size||data.length>max)throw Error('Input changed');
 return data;
}
function checkKey(key){if(!Buffer.isBuffer(key)||key.length!==32)throw Error('Expected 32-byte recovery key');}
// Only authenticated, operator-generated D1 exports are supported.
export function validateD1SQL(sql){
 const db=new DatabaseSync(':memory:',{enableForeignKeyConstraints:false,allowExtension:false});
 try{
  // Prevent SQL from opening external databases or changing security-critical settings.
  if(typeof db.setAuthorizer==='function'){
   const denied=new Set([24,25]); // SQLITE_ATTACH, SQLITE_DETACH
   db.setAuthorizer(action=>denied.has(action)?1:0);
  }else throw Error('Node SQLite authorizer required');
  db.exec(new TextDecoder('utf-8',{fatal:true}).decode(sql));
  if(db.isTransaction)throw Error('Unfinished SQL transaction');
  if(db.prepare('PRAGMA integrity_check').all().some(r=>r.integrity_check!=='ok')||db.prepare('PRAGMA foreign_key_check').get())throw Error('Database integrity failed');
  const counts={};
  for(const table of tables){
   if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))throw Error('Required table missing: '+table);
   counts[table]=db.prepare('SELECT COUNT(*) AS n FROM '+table).get().n;
  }
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='view' AND name='so_catalog'").get())throw Error('Required view missing: so_catalog');
  counts.so_catalog=db.prepare('SELECT COUNT(*) AS n FROM so_catalog').get().n;
  if(db.prepare('SELECT 1 FROM so_ledger GROUP BY user_id HAVING SUM(real_sb)<0 OR SUM(bonus_sb)<0 LIMIT 1').get())throw Error('Negative wallet');
  if(db.prepare("SELECT 1 FROM so_topups t LEFT JOIN so_ledger l ON l.kind='topup' AND l.ref=t.id WHERE t.state='paid' AND (l.id IS NULL OR l.user_id<>t.user_id OR l.real_sb<>t.sb OR l.bonus_sb<>0) LIMIT 1").get())throw Error('Topup reconciliation failed');
  if(db.prepare("SELECT 1 FROM so_receipts r JOIN orders o ON o.id=r.order_id LEFT JOIN so_ledger l ON l.kind='purchase' AND l.ref=o.id WHERE r.price>0 AND (l.id IS NULL OR l.real_sb+l.bonus_sb<>-r.price OR l.user_id<>r.user_id) LIMIT 1").get())throw Error('Purchase reconciliation failed');
  return {counts,sqlBytes:sql.length,sqlSha256:hash(sql),integrity:'ok',scope:'isolated_sql_replay'};
 }finally{db.close();}
}
async function writeArchive(sql,destination,key){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(MAGIC);
 const encrypted=Buffer.concat([cipher.update(sql),cipher.final()]);
 const archive=Buffer.concat([MAGIC,iv,cipher.getAuthTag(),encrypted]);
 await writeFile(destination,archive,{flag:'wx',mode:0o600});
 return {sqlBytes:sql.length,sqlSha256:hash(sql),scope:'encrypted_export',integrity:'not_verified'};
}
export async function archiveD1(source,destination,key){
 checkKey(key);return writeArchive(await boundedFile(source,MAX),destination,key);
}
export async function encryptD1(source,destination,key){
 checkKey(key);const sql=await boundedFile(source,MAX);
 const result=validateD1SQL(sql);await writeArchive(sql,destination,key);return result;
}
export async function verifyD1(source,key){
 checkKey(key);
 const archive=await boundedFile(source,MAX+MAGIC.length+28);
 const n=MAGIC.length;
 if(archive.length<=n+28||!archive.subarray(0,n).equals(MAGIC))throw Error('Unknown backup format');
 const decipher=createDecipheriv('aes-256-gcm',key,archive.subarray(n,n+12));
 decipher.setAAD(MAGIC);decipher.setAuthTag(archive.subarray(n+12,n+28));
 const sql=Buffer.concat([decipher.update(archive.subarray(n+28)),decipher.final()]);
 return validateD1SQL(sql);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [op,src,dst,keyPath]=process.argv.slice(2);
 try{
  if(op==='archive'&&src&&dst&&keyPath)console.log(JSON.stringify(await archiveD1(src,dst,await boundedFile(keyPath,32))));
  else if(op==='backup'&&src&&dst&&keyPath)console.log(JSON.stringify(await encryptD1(src,dst,await boundedFile(keyPath,32))));
  else if(op==='verify'&&src&&dst&&!keyPath)console.log(JSON.stringify(await verifyD1(src,await boundedFile(dst,32))));
  else throw Error('Usage: archive|backup SQL NEW_ARCHIVE KEY | verify ARCHIVE KEY');
 }catch(e){const allowed=['Negative wallet','Topup reconciliation failed','Purchase reconciliation failed','Database integrity failed','Unfinished SQL transaction','Unknown backup format','Invalid file or size limit exceeded','Expected 32-byte recovery key','Node SQLite authorizer required'];const reason=allowed.includes(e.message)?e.message:/^Required (?:table|view) missing: [a-z_]+$/.test(e.message)?e.message:e.code==='ERR_SQLITE_ERROR'?'SQLite replay error ('+(Number.isInteger(e.errcode)?e.errcode:'unknown')+')':e.code==='EEXIST'?'Destination exists':'Archive authentication, file access or SQL validation failed';console.error('D1 recovery check failed: '+reason+'; no remote restore performed.');process.exitCode=1;}
}
