// Deploy this wrapper only in the separately provisioned staging Worker.
import worker from '../../.open-next/worker.js';
import { d1Adapter } from './common.mjs';
import { renewDue } from './renewals.mjs';
export * from '../../.open-next/worker.js';
export default {
  ...worker,
  scheduled(controller, env, context) {
    context.waitUntil(renewDue(d1Adapter(env.SYSONE_DB)));
  },
};
