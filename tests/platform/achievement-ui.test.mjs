import test from 'node:test';
import assert from 'node:assert/strict';
import {achievementPercent} from '../../public/project-one/platform/game-achievements.mjs';
test('achievement progress bars are bounded',()=>{assert.equal(achievementPercent(1,3),33);assert.equal(achievementPercent(6,5),100);assert.equal(achievementPercent(-1,5),0);assert.equal(achievementPercent(1,0),0);assert.equal(achievementPercent(undefined,5),0);});
