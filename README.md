# SYSONE Project One — Web-first development

**Base release:** 1.0.1-staging.1. This is a staging implementation, not a production-ready release. The next development milestone prioritizes the browser experience and shared backend; Windows Launcher work follows web acceptance.

## Local development

Use Node.js 24.22.3 (24.x). The platform password service requires `node:crypto.argon2`; earlier Node releases may start the server but cannot handle password authentication. Do not substitute a weaker password hash to make tests pass.

```bash
nvm use # or install the version in .nvmrc
npm ci
npm run platform:test
npm run typecheck
npm run verify
npm run build
```

For isolated local browser/backend testing, use a new private data directory, never production credentials:

```bash
export SYSONE_LOCAL_DATA="$PWD/../sysone-staging-data"
export SYSONE_LOCAL_MAIL_DIR="$SYSONE_LOCAL_DATA/Mailbox"
npm run platform:local
```

Open `http://127.0.0.1:47831/project-one/platform/index.html`. Local email challenges are written to the private mailbox directory for development only. Do not upload that directory or keys to GitHub.

## Architecture and release rules

- Shared Web and Windows Launcher identity, catalog, library, and backend.
- Only Owner and explicitly authorized Admins can publish products.
- Native products occupy local SSD/HDD space and require the desktop runtime; the browser does not pretend to install or run native executables.
- SysOne Bucks operations are server-authoritative. Real CLICK payments remain disabled until merchant validation is proven.
- Original SysOne assets and fixed-focus carousel remain the design baseline.
- No fake products, achievements, balances, or unsupported controls.

## Deployment

`wrangler.jsonc` points to existing production bindings. Do not use `npm run deploy` as a staging operation. Generate a separate staging configuration using `tools/platform/staging-config.mjs`; use independently provisioned D1, R2 and KV resources and confirm the target account before deploying.

See [platform runbook](docs/platform/RUNBOOK.md), [acceptance matrix](docs/platform/ACCEPTANCE.md) and [deployment checklist](DEPLOY-CHECKLIST.md). Preserve the Windows source and existing history while working on web. A production release requires evidence for all applicable acceptance criteria, with external dependencies explicitly recorded as blocked.
