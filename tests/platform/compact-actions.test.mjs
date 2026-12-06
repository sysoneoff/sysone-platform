import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../../public/project-one/platform/platform.css',import.meta.url),'utf8');
test('standalone grid actions are compact without changing navigation card sizes',()=>{
 const rules=css.slice(css.indexOf('/* Compact standalone actions:'));
 assert.ok(rules.startsWith('/* Compact standalone actions:'));
 assert.match(rules,/\.list,\.sectionArticle,\.storageMetric,\.storagePool/);
 assert.match(rules,/\.controls > button\[type="submit"\]/);
 assert.match(rules,/justify-self:start/);
 assert.match(rules,/inline-size:fit-content/);
 assert.match(rules,/max-inline-size:100%/);
 assert.match(rules,/min-height:40px/);
 assert.match(rules,/:not\(\.fullWidthAction\)/);
 assert.doesNotMatch(rules,/\.tile\b|\.accountAction\b|\.publisherEntry\b|\.authProvider\b|\.settingsNavItem\b/);
 assert.match(rules,/\.actions > :is\(button,a\.link\)/);
 assert.match(rules,/flex:0 1 auto/);
 assert.match(rules,/overflow-wrap:anywhere/);
});
