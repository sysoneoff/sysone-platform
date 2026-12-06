import test from 'node:test';
import assert from 'node:assert/strict';
import {sanitizeInstalledPackages,productUpdate} from '../../public/project-one/platform/product-update.mjs';
const old='a'.repeat(64),latest='b'.repeat(64),p={product:'demo',installable:true,runtime:'windows.exe/1',packageDigest:latest};
test('updates compare signed package digest, not version labels',()=>{
 assert.equal(productUpdate(p,{digest:old}),true);
 assert.equal(productUpdate(p,{digest:latest}),false);
 assert.equal(productUpdate({...p,installable:false},{digest:old}),false);
 assert.equal(productUpdate({...p,runtime:'external/web'},{digest:old}),false);
 assert.equal(productUpdate(p,null),false);
 assert.equal(productUpdate(p,{digest:'bad'}),false);
});
test('inventory metadata only accepts installed IDs and valid digests',()=>{
 const items=sanitizeInstalledPackages([{product:'demo',version:'1.0',digest:old},{product:'other',version:'1',digest:old},{product:'broken',version:'1',digest:'bad'}],['demo','broken']);
 assert.equal(Object.keys(items).length,1);
 assert.equal(items.demo.digest,old);
 assert.equal(sanitizeInstalledPackages(null,['demo']).demo,undefined);
});
