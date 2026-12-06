# V7C — sandbox payments
Only the existing CLICK sandbox is supported. Never enable sandbox on a real customer database: sandbox credits are spendable test SB. No real checkout or Telegram payment bot is activated.
New authenticated topup history/status routes, MFA finance reports and offer enable/disable. Pending expiry is derived, previous order amounts remain immutable. Provider errors fail closed and an unsigned negative error field cannot cancel a prepared order. Existing ledger atomicity is retained. No migrations. UI and merchant onboarding remain separate. Integration tests exercise isolation, duplicates, negative callbacks, finance scope and offer disabling; run platform:test.

UI: Wallet shows explicit sandbox status, payment history and manual status refresh; Owner Center → Payment Center shows totals and recent orders and allows offer administration. Backend and UI must be deployed together. Real checkout and Telegram payment bot are not implemented.
