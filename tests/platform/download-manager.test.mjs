import test from 'node:test';
import assert from 'node:assert/strict';
import {progressPercent,remainingSeconds,size} from '../../public/project-one/platform/downloads.mjs';
test('Download Manager handles bounded progress and no invented ETA',()=>{
 assert.equal(progressPercent(50,100),50);assert.equal(progressPercent(150,100),100);assert.equal(progressPercent(-10,100),0);assert.equal(progressPercent(0,0),0);
 assert.equal(remainingSeconds(50,100,10),5);assert.equal(remainingSeconds(50,100,0),null);assert.equal(remainingSeconds(100,100,10),null);assert.equal(remainingSeconds(50,Infinity,10),null);
 assert.equal(size(1024),'1.0 KiB');assert.equal(size(-1),'—');
});

import {readFileSync} from 'node:fs';
test('native queue accepts first enqueue, restores account state, and reauthorizes before work',()=>{
 const queue=readFileSync(new URL('../../desktop/ProjectOne/DownloadQueue.cs',import.meta.url),'utf8');
 assert.match(queue,/if\(job!=null&&\(job==activeJob\|\|job.state=="queued"\)\)/);
 assert.match(queue,/DataFolder\(account\),"downloads.json"/);
 assert.match(queue,/j.state=="running"\|\|j.state=="queued"\)j.state="paused"/);
 assert.match(queue,/await QueueAccount\(\)!=queueAccount/);
 assert.match(queue,/ProductAction\("install",job.product,job,queueCancel.Token,queueAccount\)/);
});
