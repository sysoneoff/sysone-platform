import test from 'node:test';
import assert from 'node:assert/strict';
import { baseEdition, bootPlan } from '../../public/project-one/platform/design.mjs';
import { validate } from '../../public/project-one/model.mjs';
test('Revision zero gets the full console navigation and approved Instant Boot on each load', () => {
  const edition = baseEdition();
  validate(edition.design);
  assert.deepEqual(edition.design.nav.map(n => n.id), ['home','store','library','apps','games']);
  assert.equal(edition.design.layout.tiles, 'square');
  const plan = bootPlan(edition, false, '1');
  assert.equal(plan.settings.mode, 'instant');
  assert.equal(plan.play, true);
  assert.equal(plan.duration,1200);
  assert.equal(plan.visual,'instant-gif');
  assert.equal(bootPlan(edition, true, null).play, false);
});
test('Published Owner preferences retain session, manual and off boot controls', () => {
  const edition = baseEdition();
  edition.revision = 1;
  edition.design.boot.frequency = 'session';
  assert.equal(bootPlan(edition, false, null).play, true);
  assert.equal(bootPlan(edition, false, '1').play, false);
  edition.design.boot.frequency = 'manual';
  assert.equal(bootPlan(edition, false, null).play, false);
  edition.design.boot.frequency = 'always';
  edition.design.boot.mode = 'off';
  assert.equal(bootPlan(edition, false, null).play, false);
});
