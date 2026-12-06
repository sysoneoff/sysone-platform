extends Node

func _ready() -> void:
	var expected := OS.get_environment("SYSONE_TEST_EXPECTED")
	var deadline := Time.get_ticks_msec() + 6500
	while SysOne.get_status() != expected and Time.get_ticks_msec() < deadline:
		await get_tree().process_frame
	if SysOne.get_status() != expected:
		_fail("unexpected status: " + SysOne.get_status())
		return
	if expected == "connected":
		var context := SysOne.get_context()
		if context.get("product") != "sdk-fixture" or context.get("version") != "1.0" or SysOne.get_player_id() != "a".repeat(64) or SysOne.get_save_directory() != OS.get_environment("SYSONE_SAVE_DIR"):
			_fail("invalid context")
			return
		context["product"] = "mutated"
		if SysOne.get_context().get("product") != "sdk-fixture":
			_fail("context mutation leaked")
			return
		# Mock accepts only one request, then closes its listener.
		if await SysOne.refresh_context():
			_fail("closed host still connected")
			return
		if SysOne.get_status() != "disconnected" or not SysOne.get_context().is_empty() or not SysOne.get_player_id().is_empty() or not SysOne.get_save_directory().is_empty():
			_fail("stale context retained")
			return
	elif not SysOne.get_context().is_empty() or not SysOne.get_player_id().is_empty() or not SysOne.get_save_directory().is_empty():
		_fail("unavailable context exposed")
		return
	print("SYSONE_GODOT_PASS " + expected)
	get_tree().quit(0)

func _fail(message: String) -> void:
	push_error(message)
	get_tree().quit(1)
