# V11C Publisher integrity audit
- Live Windows publication, entitled manifest retrieval and paid readiness/key release bind the current signed manifest to registry product, version, runtime and SHA-256 digest. Reject missing package, unsupported catalog mutation methods and malformed signed manifest structures.
- Existing catalog media inheritance is retained: omission copies previous revision media within the same transaction. Existing optimistic revision and scope guards remain.
- Regression checks use isolated signed test data and mocked registry responses; no live catalog entries or GitHub binary assets created. These checks do not prove remote asset existence, native Windows acceptance, or upload recovery. Paid distribution remains disabled until independently configured and tested.
