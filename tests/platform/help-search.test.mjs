import test from 'node:test';
import assert from 'node:assert/strict';
import {matchingGuides} from '../../public/project-one/platform/screens.mjs';
test('Help searches only supplied published guide titles and text',()=>{
 const guides=[{id:'a',title:'Install',body:'Signed package'},{id:'b',title:'Storage',body:'Drive'}];
 assert.deepEqual(matchingGuides(guides,' SIGNED ').map(g=>g.id),['a']);
 assert.deepEqual(matchingGuides(guides,'storage').map(g=>g.id),['b']);
 assert.deepEqual(matchingGuides(guides,'no-match'),[]);
 assert.deepEqual(matchingGuides(guides,''),guides);
});
