import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {encryptD1,verifyD1,validateD1SQL,archiveD1} from '../../tools/platform/d1-recovery.mjs';
const fixture=`
CREATE TABLE users(id TEXT PRIMARY KEY);
CREATE TABLE sessions(id TEXT);
CREATE TABLE products(id TEXT);
CREATE TABLE orders(id TEXT PRIMARY KEY);
CREATE TABLE entitlements(id TEXT);
CREATE TABLE so_ledger(id TEXT,user_id TEXT,kind TEXT,ref TEXT,real_sb INT,bonus_sb INT);
CREATE TABLE so_topups(id TEXT,user_id TEXT,state TEXT,sb INT);
CREATE TABLE so_receipts(order_id TEXT,user_id TEXT,price INT);
CREATE TABLE so_editions(product TEXT,revision INTEGER,state TEXT,PRIMARY KEY(product,revision));
CREATE VIEW so_catalog AS SELECT e.* FROM so_editions e WHERE e.state='live' AND e.revision=(SELECT MAX(x.revision) FROM so_editions x WHERE x.product=e.product AND x.state<>'draft');
INSERT INTO so_editions VALUES('fixture-product',1,'live'),('fixture-product',2,'draft');
CREATE TABLE project_one_design(revision INT);
INSERT INTO users VALUES('fixture');
INSERT INTO so_ledger VALUES('credit','fixture','topup','order',10,0);
INSERT INTO so_topups VALUES('order','fixture','paid',10);
`;
test('D1 archive replays authenticated SQL, refuses corrupt backups and existing targets',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'sysone-d1-recovery-'));
 try{
  const sql=join(dir,'dump.sql'),out=join(dir,'backup.enc'),key=randomBytes(32);
  await writeFile(sql,fixture);
  const report=await encryptD1(sql,out,key);
  assert.equal(report.counts.users,1);
  assert.equal(report.counts.so_editions,2);
  assert.equal(report.counts.so_catalog,1);
  assert.deepEqual(await verifyD1(out,key),report);
  await assert.rejects(()=>encryptD1(sql,out,key));
  await assert.rejects(()=>verifyD1(out,randomBytes(32)));
  const data=await readFile(out);assert.equal(data.includes(Buffer.from('CREATE TABLE')),false);
  data[data.length-1]^=1;await writeFile(out,data);
  await assert.rejects(()=>verifyD1(out,key));
  assert.throws(()=>validateD1SQL(Buffer.from(fixture+'UPDATE so_ledger SET real_sb=-1;')),/Negative wallet/);
  assert.throws(()=>validateD1SQL(Buffer.from('CREATE TABLE users(id TEXT);')),/Required table missing/);
  assert.throws(()=>validateD1SQL(Buffer.from(fixture+"ATTACH DATABASE ':memory:' AS other;")),/authoriz/i);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('D1 archive can preserve an unverified export without claiming recovery success',async()=>{const dir=await mkdtemp(join(tmpdir(),'sysone-d1-unverified-'));try{const sql=join(dir,'dump.sql'),out=join(dir,'backup.enc'),key=randomBytes(32);await writeFile(sql,'CREATE TABLE users(id TEXT);');assert.equal((await archiveD1(sql,out,key)).integrity,'not_verified');await assert.rejects(()=>verifyD1(out,key),/Required table missing/);assert.ok((await readFile(out)).length>0);}finally{await rm(dir,{recursive:true,force:true});}});

test('D1 recovery requires the actual catalog backing table and queryable view',()=>{
 assert.throws(()=>validateD1SQL(Buffer.from(fixture+'DROP VIEW so_catalog;')),/Required view missing: so_catalog/);
 assert.throws(()=>validateD1SQL(Buffer.from(fixture+'DROP VIEW so_catalog;CREATE TABLE so_catalog(product TEXT);')),/Required view missing: so_catalog/);
 assert.throws(()=>validateD1SQL(Buffer.from(fixture+'DROP VIEW so_catalog;DROP TABLE so_editions;')),/Required table missing: so_editions/);
 assert.throws(()=>validateD1SQL(Buffer.from(fixture+'DROP VIEW so_catalog;CREATE VIEW so_catalog AS SELECT * FROM missing_table;')),/no such table/);
});
