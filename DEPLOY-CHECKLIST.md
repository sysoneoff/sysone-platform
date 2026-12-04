# Project One — staging and release checklist

- [ ] Node.js 24.22.3 (24.x); verify `typeof require('node:crypto').argon2 === 'function'`.
- [ ] `npm ci`, `npm run platform:test`, `npm run verify`, `npm run typecheck`, `npm run build` succeed.
- [ ] Browser tests cover registration, login, profile, catalog, library, search, owner permissions, empty states and mobile layouts.
- [ ] No demo products or fake financial confirmations are visible in the production build.
- [ ] Audit dependencies, secrets, authorization, payment idempotency and package access.
- [ ] Confirm the actual hosting account and staging resources; generate an isolated staging config. Never use the production configuration for a staging test.
- [ ] Back up D1 and verify restoration before changing the production database; migration is additive and reversible at the application level.
- [ ] Verify actual merchant sandbox and independently confirmed payment status before enabling CLICK.
- [ ] Verify browser staging against the 25-module acceptance matrix; leave desktop-only controls unavailable in the web interface.
- [ ] Deploy production only after explicit release approval and documented rollback instructions.

See `docs/platform/RUNBOOK.md` for the concrete staging and testing commands. A working UI alone is not acceptance evidence. No production deployment is performed by these instructions.
