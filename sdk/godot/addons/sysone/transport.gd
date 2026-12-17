extends RefCounted
## One request per connection. Never block the main game thread on network I/O.
const MAX_REQUEST := 4096
const MAX_RESPONSE := 8192
const TIMEOUT_MS := 4000
const METHODS := ["hello", "ping", "context", "session.ready", "session.poll", "session.saved", "session.restored", "achievement.report", "cloud.ticket", "game.integration", "capture.submit"]

static func valid_hex(value: String, length: int) -> bool:
	if value.length() != length:
		return false
	for character in value:
		if not "0123456789abcdef".contains(character):
			return false
	return true

static func valid_environment(version: String, port_text: String, nonce: String) -> bool:
	if version != "1" or port_text.is_empty() or port_text.length() > 5:
		return false
	for character in port_text:
		if not "0123456789".contains(character):
			return false
	return int(port_text) >= 1 and int(port_text) <= 65535 and valid_hex(nonce, 64)

static func parse_reply(raw: PackedByteArray, request_id: String) -> Dictionary:
	var parsed: Variant = JSON.parse_string(raw.get_string_from_utf8())
	if not parsed is Dictionary:
		return {"ok": false, "error": "invalid_reply"}
	var reply: Dictionary = parsed
	if reply.get("v") != 1 or reply.get("id") != request_id:
		return {"ok": false, "error": "invalid_reply"}
	if reply.get("ok") != true:
		# Do not propagate untrusted text, nonce or other data to logs.
		return {"ok": false, "error": "request_rejected"}
	return reply

static func request_runtime(tree: SceneTree, port: int, nonce: String, method: String, payload: Dictionary = {}) -> Dictionary:
	if port < 1 or port > 65535 or not valid_hex(nonce, 64) or not method in METHODS:
		return {"ok": false, "error": "invalid_request"}
	var request_id := Crypto.new().generate_random_bytes(16).hex_encode()
	var request := {"v": 1, "id": request_id, "nonce": nonce, "method": method}
	if method == "achievement.report":
		request["achievement"] = payload.get("achievement", "")
		request["progress"] = payload.get("progress", 0)
	elif method == "cloud.ticket":
		for field in ["operation", "slot", "baseVersion", "version", "size", "digest"]:
			if payload.has(field):
				request[field] = payload[field]
	elif method == "capture.submit":
		request["capability"] = "capture-png/1"
		for field in ["slot", "size", "digest"]:
			request[field] = payload.get(field)
	elif method in ["session.poll", "session.saved", "session.restored"]:
		request["capability"] = "save-exit/1"
		if method != "session.poll":
			request["slot"] = payload.get("slot", "")
		if method == "session.saved":
			request["saveRequest"] = payload.get("saveRequest", "")
	var frame := (JSON.stringify(request) + "\n").to_utf8_buffer()
	if frame.size() > MAX_REQUEST:
		return {"ok": false, "error": "request_too_large"}
	var peer := StreamPeerTCP.new()
	if peer.connect_to_host("127.0.0.1", port) != OK:
		return {"ok": false, "error": "connection_failed"}
	var deadline := Time.get_ticks_msec() + TIMEOUT_MS
	var sent := 0
	var received := PackedByteArray()
	var result := {"ok": false, "error": "timeout"}
	while Time.get_ticks_msec() < deadline:
		var polled := peer.poll()
		var status := peer.get_status()
		if polled != OK:
			result = {"ok": false, "error": "connection_failed"}
			break
		if status == StreamPeerTCP.STATUS_CONNECTED:
			if sent < frame.size():
				var wrote := peer.put_partial_data(frame.slice(sent))
				if wrote[0] != OK:
					result = {"ok": false, "error": "send_failed"}
					break
				sent += int(wrote[1])
			if sent == frame.size():
				var available := peer.get_available_bytes()
				if available > 0:
					var read := peer.get_partial_data(mini(available, MAX_RESPONSE - received.size()))
					if read[0] != OK:
						result = {"ok": false, "error": "receive_failed"}
						break
					received.append_array(read[1])
					var end := received.find(10)
					if end >= 0:
						result = parse_reply(received.slice(0, end), request_id)
						break
					if received.size() >= MAX_RESPONSE:
						result = {"ok": false, "error": "response_too_large"}
						break
		elif status != StreamPeerTCP.STATUS_CONNECTING:
			result = {"ok": false, "error": "connection_closed"}
			break
		await tree.process_frame
	peer.disconnect_from_host()
	return result
