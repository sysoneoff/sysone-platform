# Synchronized Windows / Web release cycle

Windows is an installed EXE with local UI assets and native runtime. It uses WebView2 to render the local shell, not a remote web page wrapper. A full native UI rewrite is a separate project. Do not replace local shell resources with remote navigation.

The Windows QA workflow triggers on web, desktop and shared source changes on the integration branch. Every run allocates 1.1.RUN_NUMBER; a rerun is the same candidate version, not a new public release. Never overwrite a published installer. Metadata-only changes under public/project-one/updates do not trigger another Windows build. Existing 1.0.5 signed candidate remains separate. Failed builds never change the public stable pointer.

After successful CI, use the verified trusted candidate artifact (not QA installer). Keep the offline release private key on the operator's computer; no secret in GitHub or Cloudflare. The operator must approve the exact Windows installer after real device acceptance. Use tools/project-one/verify-release-candidate.mjs and tools/platform/sign-launcher-update.mjs; then publish the exact version tag and installer, verify the public asset, deploy matching stable.json to the existing production Worker. Web deployment must use the same source revision as the accepted installer to keep UI in sync. The deployed Worker configuration must be the existing live zero-cost target, not the default wrangler.jsonc. This change automates build and versioning only, not public promotion or signing. Existing updater prompts for installation, not silent updates.

