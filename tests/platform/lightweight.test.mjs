import test from 'node:test';
import assert from 'node:assert/strict';
import { platform } from '../../tools/platform/service.mjs';
for (const path of ['friends','messages','parties/create','achievements','cloud/commit','owner/badge','owner/quota']) {
  test('Retired endpoint fails before storage access: ' + path, async () => {
    const response = await platform(new Request('https://example.invalid/api/v1/' + path), path, null, null, {});
    assert.equal(response.status, 410);
    assert.equal((await response.json()).error, 'product_managed_feature');
  });
}
