extends RefCounted
## Only the public, product-scoped runtime snapshot. No provider login or transport.
static func _integer(value: Variant, minimum: int, maximum: int) -> bool:
	if not (value is int or value is float):
		return false
	return value >= minimum and value <= maximum and floor(float(value)) == float(value)

static func _identifier(value: Variant, minimum: int, maximum: int, extra: String) -> bool:
	if not value is String or value.length() < minimum or value.length() > maximum:
		return false
	const ALNUM := "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
	if not ALNUM.contains(value.substr(0, 1)):
		return false
	for character in value:
		if not (ALNUM + extra).contains(character):
			return false
	return true

static func valid(value: Variant, product: String) -> bool:
	if not value is Dictionary:
		return false
	var d: Dictionary = value
	if d.get("product") != product or product.is_empty() or d.get("transport") != "game-managed" or not d.get("runtimeVerified") is bool or d.runtimeVerified or not d.get("enabled") is bool or not _integer(d.get("revision"), 0, 2147483647):
		return false
	var mode: Variant = d.get("mode")
	var provider: Variant = d.get("provider")
	var status: Variant = d.get("status")
	var allowed := ["product", "revision", "mode", "provider", "enabled", "status", "transport", "runtimeVerified"]
	if d.enabled:
		allowed.append_array(["protocol", "maxPlayers"])
		if provider == "eos":
			allowed.append_array(["eosOwnership", "eosProductId", "sandboxId", "deploymentId", "clientId"])
	for key in d:
		if not key in allowed:
			return false
	if status == "default":
		return d.revision == 0 and mode == "singleplayer" and provider == "none" and not d.enabled
	if status == "legacy":
		return d.revision == 0 and mode == "multiplayer" and provider == "eos" and not d.enabled
	if status == "not_applicable":
		return d.revision == 0 and mode == "not_applicable" and provider == "none" and not d.enabled
	if status != "configured" or d.revision < 1:
		return false
	if mode == "singleplayer":
		return provider == "none" and not d.enabled
	if not mode in ["multiplayer", "both"] or not provider in ["eos", "custom"]:
		return false
	if not d.enabled:
		return true
	if not _identifier(d.get("protocol"), 1, 64, "_.-") or not _integer(d.get("maxPlayers"), 2, 64):
		return false
	if provider == "eos":
		if not d.get("eosOwnership") in ["sysone", "external"]:
			return false
		for key in ["eosProductId", "sandboxId", "deploymentId", "clientId"]:
			if not _identifier(d.get(key), 8, 128, "_-"):
				return false
	return true

## A build pins public IDs and protocol. Never silently switch to a different deployment.
static func matches_build(snapshot: Dictionary, build: Dictionary) -> bool:
	var product: Variant = build.get("product")
	if not product is String or not valid(snapshot, product) or not snapshot.enabled or snapshot.status != "configured":
		return false
	var keys := ["product", "mode", "provider", "protocol", "maxPlayers"]
	if snapshot.provider == "eos":
		keys.append_array(["eosOwnership", "eosProductId", "sandboxId", "deploymentId", "clientId"])
	if build.size() != keys.size():
		return false
	for key in keys:
		if not build.has(key) or build[key] != snapshot[key]:
			return false
	return true
