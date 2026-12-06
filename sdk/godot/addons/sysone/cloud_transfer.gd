extends RefCounted
## Direct storage transfers: no main Launcher HTTP endpoint, no automatic local-file overwrite.
const Transport = preload("res://addons/sysone/transport.gd")
const MAX_BYTES := 16777216

static func digest(data: PackedByteArray) -> String:
	var hashing := HashingContext.new()
	if hashing.start(HashingContext.HASH_SHA256) != OK or hashing.update(data) != OK:
		return ""
	return hashing.finish().hex_encode()

static func valid_id(value: String) -> bool:
	if value.is_empty() or value.length() > 96:
		return false
	const FIRST := "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	const REST := FIRST + "_-"
	if not FIRST.contains(value[0]):
		return false
	for character in value:
		if not REST.contains(character):
			return false
	return true

static func valid_ticket(t: Dictionary) -> bool:
	var size: Variant = t.get("size")
	if not (size is int or size is float) or float(size) != floor(float(size)) or size < 1 or size > MAX_BYTES:
		return false
	if not valid_id(str(t.get("version", ""))) or not Transport.valid_hex(str(t.get("digest", "")), 64):
		return false
	var expression := RegEx.new()
	if expression.compile("^https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+[a-z]{2,63}/v1/save$") != OK or expression.search(str(t.get("url", ""))) == null:
		return false
	var ticket := str(t.get("ticket", ""))
	if ticket.length() != 32:
		return false
	for character in ticket:
		if not "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-".contains(character):
			return false
	return true

static func transfer(owner: Node, t: Dictionary, upload: bool, data: PackedByteArray = PackedByteArray()) -> Dictionary:
	if not valid_ticket(t):
		return {"ok": false, "error": "invalid_ticket"}
	if upload and (data.size() != int(t.size) or digest(data) != t.digest):
		return {"ok": false, "error": "checksum_mismatch"}
	var http := HTTPRequest.new()
	http.process_mode = Node.PROCESS_MODE_ALWAYS
	http.use_threads = true
	http.timeout = 45.0
	http.max_redirects = 0
	http.accept_gzip = false
	http.body_size_limit = 4096 if upload else int(t.size)
	owner.add_child(http)
	var headers := PackedStringArray(["Authorization: Bearer " + str(t.ticket)])
	if upload:
		headers.append("Content-Type: application/octet-stream")
	var error := http.request_raw(str(t.url), headers, HTTPClient.METHOD_PUT if upload else HTTPClient.METHOD_GET, data)
	if error != OK:
		http.queue_free()
		return {"ok": false, "error": "connection_failed"}
	var result: Array = await http.request_completed
	http.queue_free()
	if result[0] != HTTPRequest.RESULT_SUCCESS:
		return {"ok": false, "error": "transfer_unconfirmed"}
	if result[1] != 200:
		return {"ok": false, "error": "conflict_or_quota" if result[1] == 409 else "transfer_rejected"}
	var body: PackedByteArray = result[3]
	if upload:
		var reply: Variant = JSON.parse_string(body.get_string_from_utf8())
		if not reply is Dictionary or reply.get("version") != t.version or reply.get("digest") != t.digest or reply.get("size") != t.size:
			return {"ok": false, "error": "commit_unconfirmed"}
		return {"ok": true, "version": t.version, "digest": t.digest, "size": int(t.size)}
	if body.size() != int(t.size) or digest(body) != t.digest:
		return {"ok": false, "error": "checksum_mismatch"}
	return {"ok": true, "version": t.version, "digest": t.digest, "size": int(t.size), "data": body}
