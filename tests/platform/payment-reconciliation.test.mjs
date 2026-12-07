import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {paymentReconciliation} from '../../tools/platform/payment-reconciliation.mjs';
test('local accounting audit detects mismatches, expired preparations and unexpected credits without writes',async()=>{
 const conn=new DatabaseSync(':memory:');
 try{
 conn.exec(`
 CREATE TABLE so_topups(id TEXT,user_id TEXT,uzs INTEGER,sb INTEGER,state TEXT,expires INTEGER,provider_tx TEXT,prepare_id INTEGER);
 CREATE TABLE so_payment_events(provider_tx TEXT,action INTEGER,order_id TEXT,amount INTEGER);
 CREATE TABLE so_ledger(id TEXT,user_id TEXT,real_sb INTEGER,bonus_sb INTEGER,kind TEXT,ref TEXT);
 INSERT INTO so_topups VALUES ('ok','u',1000,10,'paid',unixepoch()+60,'tx1',1),('bad','u',1000,10,'paid',unixepoch()+60,'tx2',2),('late','u',1000,10,'prepared',unixepoch()-1,'tx3',3),('pending','u',1000,10,'pending',unixepoch()+60,NULL,NULL),('empty','u',1000,10,'pending',unixepoch()+60,NULL,NULL);
 INSERT INTO so_payment_events VALUES ('tx1',0,'ok',1000),('tx1',1,'ok',1000),('tx2',0,'bad',999),('tx3',0,'late',1000);
 INSERT INTO so_ledger VALUES ('l1','u',10,0,'topup','ok'),('l2','other',10,0,'topup','bad'),('l3','u',10,0,'topup','pending');
 PRAGMA query_only=ON;
 `);
 const db={all:async(q,...p)=>conn.prepare(q).all(...p)};
 const result=await paymentReconciliation(db);
 assert.equal(result.checked,5);assert.equal(result.providerVerified,false);
 assert.deepEqual(Object.fromEntries(result.items.map(r=>[r.id,r.issues])),{pending:['unexpected_credit'],late:['expired_prepared'],bad:['prepare_mismatch','complete_mismatch','ledger_mismatch']});
 assert.equal((await paymentReconciliation(db,5)).checked,0);
 assert.equal(conn.prepare('SELECT COUNT(*) AS n FROM so_ledger').get().n,3);
 }finally{conn.close();}
});
