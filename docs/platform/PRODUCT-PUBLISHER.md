# Product Publisher V1
Owner Center → Product Publisher · Mahsulotlar. Requires elevated catalog.write scope.
1. Create product ID, name, type, description and price. Save a draft.
2. Select Windows GitHub distribution or external Web. For Windows prepare/upload with the existing distribution CLI; attach only signed envelope.json in Publisher. Registering an envelope does not publish the product. The package is assigned to an edition when the draft is saved.
3. Review the text-only preview and publish a new immutable revision. Direct public Windows products are free only. External products must implement the actual launch endpoint. Existing external credentials are preserved by same-product revision on the backend; the hash is never returned by list APIs.
4. History can be selected as the basis for a new revision. Hide adds a hidden edition; existing entitlement records remain. A draft does not replace the currently live public revision.
5. The product list is paginated (50 per request); filters and counts apply to loaded rows. Legacy internal signed package upload remains available in the compatibility tools, blocked in zero-cost mode.
No new database schema is required. Real media art, trailer, system requirements, automated remote upload from UI, private R2, production Windows tests, and full one-window EXE Runtime remain follow-up work. Do not put signing keys into the browser.
