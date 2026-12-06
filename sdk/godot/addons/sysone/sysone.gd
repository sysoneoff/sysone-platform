extends Node
## Autoload singleton: SysOne. A cooperative runtime context, not a DRM boundary.
signal status_changed(status: String)
signal context_ready(context: Dictionary)
signal connection_lost

const Transport = preload("res://addons/sysone/transport.gd")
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
	var result: Dictionary = await Transport.call(get_tree(), _port, _nonce, "context")
	if generation != _generation:
		return false
	_busy = false
	if result.get("ok") == true and _valid_context(result.get("context")):
		var previous := _context
		var data: Dictionary = result["context"]
		# Only documented fields, no arbitrary server properties.
		_context = {"product": data.product, "version": data.version, "player": data.player, "saveDirectory": data.saveDirectory, "runtime": data.runtime}
		_set_status("connected")
		if previous != _context:
			context_ready.emit(get_context())
		return true
	var was_connected := is_connected_to_launcher()
	_context.clear()
	_set_status("disconnected")
	if was_connected:
		connection_lost.emit()
	return false

## Absolute monotonic progress; a failed response can be safely retried.
func report_achievement(achievement: String, progress: int = 1) -> bool:
	if not is_connected_to_launcher() or _busy or achievement.is_empty() or achievement.length() > 96 or progress < 1 or progress > 1000000000:
		return false
	_busy = true
	var generation := _generation
	var response: Dictionary = await Transport.call(get_tree(), _port, _nonce, "achievement.report", {"achievement": achievement, "progress": progress})
	if generation != _generation:
		return false
	_busy = false
	return response.get("ok") == true

func _exit_tree() -> void:
	_generation += 1
	if is_instance_valid(_timer) and _timer.timeout.is_connected(_heartbeat):
		_timer.timeout.disconnect(_heartbeat)
	_timer = null
	_context.clear()
	_nonce = ""
	_port = 0
	_busy = false
