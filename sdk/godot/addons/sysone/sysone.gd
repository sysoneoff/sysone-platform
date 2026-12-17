extends Node
## Autoload singleton: SysOne. A cooperative runtime context, not a DRM boundary.
signal status_changed(status: String)
signal context_ready(context: Dictionary)
signal connection_lost

const Transport = preload("res://addons/sysone/transport.gd")
const CloudTransfer = preload("res://addons/sysone/cloud_transfer.gd")
const GameIntegration = preload("res://addons/sysone/game_integration.gd")
const HEARTBEAT_SECONDS := 15.0
const DEV_SETTING := "sysone/allow_editor_standalone"
var _context: Dictionary = {}
var _status := "initializing"
var _port := 0
var _nonce := ""
var _busy := false
var _timer: SceneTreeTimer
var _generation := 0
var _expected_product := ""
var _expected_save := ""

func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	var version := OS.get_environment("SYSONE_SDK_VERSION")
	var port_text := OS.get_environment("SYSONE_SDK_PORT")
	var nonce := OS.get_environment("SYSONE_SDK_NONCE")
	_expected_product = OS.get_environment("SYSONE_PRODUCT")
	_expected_save = OS.get_environment("SYSONE_SAVE_DIR")
	var no_runtime := version.is_empty() and port_text.is_empty() and nonce.is_empty() and _expected_product.is_empty() and _expected_save.is_empty() and OS.get_environment("SYSONE_RUNTIME").is_empty()
	if no_runtime:
		if OS.has_feature("editor") and OS.is_debug_build() and ProjectSettings.get_setting(DEV_SETTING, false) == true:
			_set_status("development")
		else:
			_set_status("unavailable")
		return
	if not Transport.valid_environment(version, port_text, nonce) or _expected_product.is_empty() or _expected_save.is_empty() or OS.get_environment("SYSONE_RUNTIME") != "windows.exe/1":
		_set_status("unavailable")
		return
	_port = int(port_text)
	_nonce = nonce
	_schedule_heartbeat()
	call_deferred("refresh_context")

func _schedule_heartbeat() -> void:
	if _port == 0 or not is_inside_tree():
		return
	_timer = get_tree().create_timer(HEARTBEAT_SECONDS, true, false, true)
	_timer.timeout.connect(_heartbeat, CONNECT_ONE_SHOT)

func _heartbeat() -> void:
	_timer = null
	if not _busy:
		refresh_context()
	_schedule_heartbeat()

func _set_status(value: String) -> void:
	if _status != value:
		_status = value
		status_changed.emit(value)

func get_status() -> String:
	return _status

func is_connected_to_launcher() -> bool:
	return _status == "connected" and not _context.is_empty()

func is_development() -> bool:
	return _status == "development"

func get_context() -> Dictionary:
	return _context.duplicate(true) if is_connected_to_launcher() else {}

## Signal only after the product has initialized its own scene or service.
func signal_ready() -> bool:
	var response := await _session_request("session.ready")
	return response.get("ok") == true and is_connected_to_launcher()

func discover_methods() -> Array:
	var reply := await _session_request("hello")
	var methods: Variant = reply.get("methods")
	if not methods is Array or methods.size() > Transport.METHODS.size():
		return []
	return methods.filter(func(method: Variant) -> bool: return method in Transport.METHODS)

## Calling this opts the product into save-and-exit. Poll only if ready to handle both fields.
func poll_save_session() -> Dictionary:
	var reply := await _session_request("session.poll")
	var state: Variant = reply.get("session")
	if not state is Dictionary:
		return {"ok": false}
	var request: Variant = state.get("saveRequest", "")
	var slot: Variant = state.get("resumeSlot", "")
	if not request is String or (not request.is_empty() and not Transport.valid_hex(request, 32)):
		return {"ok": false}
	if not slot is String or (not slot.is_empty() and not CloudTransfer.valid_id(slot)):
		return {"ok": false}
	return {"ok": true, "saveRequest": request, "resumeSlot": slot}

## Call after persisting a local checkpoint. Exit with code 0 after receiving confirmation.
func acknowledge_save(request: String, slot: String) -> bool:
	if not Transport.valid_hex(request, 32) or not CloudTransfer.valid_id(slot):
		return false
	var reply := await _session_request("session.saved", {"saveRequest": request, "slot": slot})
	return reply.get("ok") == true

func acknowledge_restore(slot: String) -> bool:
	if not CloudTransfer.valid_id(slot):
		return false
	var reply := await _session_request("session.restored", {"slot": slot})
	return reply.get("ok") == true

func _session_request(method: String, payload: Dictionary = {}) -> Dictionary:
	if not is_connected_to_launcher() or _busy:
		return {}
	_busy = true
	var generation := _generation
	var reply := await Transport.request_runtime(get_tree(), _port, _nonce, method, payload)
	if generation != _generation:
		return {}
	_busy = false
	# A valid application-level rejection is not evidence of a dead transport.
	if reply.get("ok") != true and reply.get("error") != "request_rejected":
		_mark_disconnected()
	return reply

## Explicit game-owned screenshot, invoked only in response to the player's action.
## Pass the game's rendered Image (e.g. after RenderingServer.frame_post_draw), never a desktop image.
func submit_screenshot(image: Image) -> bool:
	if not is_connected_to_launcher() or _busy or image == null or image.is_empty():
		return false
	if image.get_width() > 8192 or image.get_height() > 8192 or image.get_width() * image.get_height() > 8400000:
		return false
	var png := image.save_png_to_buffer()
	if png.size() < 24 or png.size() > 8 * 1024 * 1024:
		return false
	var digest := CloudTransfer.digest(png)
	if not Transport.valid_hex(digest, 64):
		return false
	var slot := Crypto.new().generate_random_bytes(16).hex_encode()
	var path := get_save_directory().path_join(".sysone-capture-" + slot + ".png")
	if FileAccess.file_exists(path):
		return false
	var file := FileAccess.open(path, FileAccess.WRITE)
	if file == null:
		return false
	file.store_buffer(png)
	file.close()
	var response := await _session_request("capture.submit", {"slot": slot, "size": png.size(), "digest": digest})
	DirAccess.remove_absolute(path)
	return response.get("ok") == true

func get_player_id() -> String:
	return str(_context.get("player", "")) if is_connected_to_launcher() else ""

func get_save_directory() -> String:
	if is_connected_to_launcher():
		return str(_context.get("saveDirectory", ""))
	if is_development():
		return "user://sysone-development"
	return ""

func _valid_context(value: Variant) -> bool:
	if not value is Dictionary:
		return false
	var data: Dictionary = value
	for field in ["product", "version", "player", "saveDirectory", "runtime"]:
		if not data.get(field) is String or str(data[field]).is_empty():
			return false
	return data.product == _expected_product and data.saveDirectory == _expected_save and data.runtime == "windows.exe/1" and data.version.length() <= 64 and Transport.valid_hex(data.player, 64)

func refresh_context() -> bool:
	if _port == 0 or _busy or not is_inside_tree():
		return false
	_busy = true
	var generation := _generation
	var result: Dictionary = await Transport.request_runtime(get_tree(), _port, _nonce, "context")
	if generation != _generation:
		return false
	_busy = false
	if result.get("ok") == true and _valid_context(result.get("context")):
		var previous := _context
		var data: Dictionary = result["context"]
		# Only documented fields, no arbitrary server properties.
		_context = {"product": data.product, "version": data.version, "player": data.player, "saveDirectory": data.saveDirectory, "runtime": data.runtime}
		if data.get("session") is String and Transport.valid_hex(data.session, 32):
			_context["session"] = data.session
		_set_status("connected")
		if previous != _context:
			context_ready.emit(get_context())
		return true
	_mark_disconnected()
	return false

func _mark_disconnected() -> void:
	var was_connected := is_connected_to_launcher()
	_context.clear()
	_set_status("disconnected")
	if was_connected:
		connection_lost.emit()

## Read a fresh configuration only when needed. Unavailable is not singleplayer.
func read_game_integration() -> Dictionary:
	if not is_connected_to_launcher() or _busy:
		return {"ok": false, "error": "runtime_unavailable_or_busy"}
	_busy = true
	var generation := _generation
	var response: Dictionary = await Transport.request_runtime(get_tree(), _port, _nonce, "game.integration")
	if generation != _generation:
		return {"ok": false, "error": "session_closed"}
	_busy = false
	if response.get("ok") != true or not is_connected_to_launcher() or not GameIntegration.valid(response.get("integration"), _expected_product):
		return {"ok": false, "error": "integration_unconfirmed"}
	return {"ok": true, "integration": response.integration.duplicate(true)}

## Game-owned build metadata contains only public configuration, never secrets.
func matches_multiplayer_build(snapshot: Dictionary, build: Dictionary) -> bool:
	return is_connected_to_launcher() and snapshot.get("product") == _expected_product and GameIntegration.matches_build(snapshot, build)

## Absolute monotonic progress; a failed response can be safely retried.
func report_achievement(achievement: String, progress: int = 1) -> bool:
	if not is_connected_to_launcher() or _busy or achievement.is_empty() or achievement.length() > 96 or progress < 1 or progress > 1000000000:
		return false
	_busy = true
	var generation := _generation
	var response: Dictionary = await Transport.request_runtime(get_tree(), _port, _nonce, "achievement.report", {"achievement": achievement, "progress": progress})
	if generation != _generation:
		return false
	_busy = false
	return response.get("ok") == true

## Upload a game-provided serialized snapshot; base is the last confirmed cloud revision.
## Keep the local save until success. A rejected result must not overwrite local progress.
func cloud_upload(slot: String, data: PackedByteArray, base_version: String = "") -> Dictionary:
	if not CloudTransfer.valid_id(slot) or (not base_version.is_empty() and not CloudTransfer.valid_id(base_version)) or data.is_empty() or data.size() > CloudTransfer.MAX_BYTES:
		return {"ok": false, "error": "invalid_save"}
	var snapshot := data.duplicate()
	return await _cloud_request({"operation": "upload", "slot": slot, "baseVersion": base_version, "size": snapshot.size(), "digest": CloudTransfer.digest(snapshot)}, snapshot)

## Returns verified bytes without writing to any path. Game decides whether to restore them.
func cloud_download(slot: String, version: String = "") -> Dictionary:
	if not CloudTransfer.valid_id(slot) or (not version.is_empty() and not CloudTransfer.valid_id(version)):
		return {"ok": false, "error": "invalid_save"}
	return await _cloud_request({"operation": "download", "slot": slot, "version": version})

func _cloud_request(payload: Dictionary, data: PackedByteArray = PackedByteArray()) -> Dictionary:
	if not is_connected_to_launcher() or _busy:
		return {"ok": false, "error": "runtime_unavailable_or_busy"}
	_busy = true
	var generation := _generation
	var response: Dictionary = await Transport.request_runtime(get_tree(), _port, _nonce, "cloud.ticket", payload)
	if generation != _generation:
		return {"ok": false, "error": "session_closed"}
	var result := {"ok": false, "error": "ticket_unavailable"}
	if response.get("ok") == true and response.get("save") is Dictionary:
		var ticket: Dictionary = response.save
		if ticket.get("missing") == true and payload.operation == "download":
			result = {"ok": true, "missing": true}
		elif payload.operation == "upload" and (ticket.get("digest") != payload.digest or ticket.get("size") != payload.size or ticket.get("base") != payload.baseVersion):
			result = {"ok": false, "error": "invalid_ticket"}
		elif payload.operation == "download" and not str(payload.get("version", "")).is_empty() and ticket.get("version") != payload.version:
			result = {"ok": false, "error": "invalid_ticket"}
		else:
			result = await CloudTransfer.transfer(self, ticket, payload.operation == "upload", data)
	if generation != _generation:
		return {"ok": false, "error": "session_closed"}
	_busy = false
	return result

func _exit_tree() -> void:
	_generation += 1
	if is_instance_valid(_timer) and _timer.timeout.is_connected(_heartbeat):
		_timer.timeout.disconnect(_heartbeat)
	_timer = null
	_context.clear()
	_nonce = ""
	_port = 0
	_busy = false
