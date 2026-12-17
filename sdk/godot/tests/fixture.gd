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
		var mode := OS.get_environment("SYSONE_TEST_MODE")
		if mode.begins_with("integration-"):
			var result := await SysOne.read_game_integration()
			var valid := mode in ["integration-eos", "integration-custom", "integration-disabled", "integration-solo", "integration-legacy"]
			if result.get("ok") != valid:
				_fail("unexpected integration status")
				return
			if valid:
				var snapshot: Dictionary = result.integration
				var build := {"product": "sdk-fixture", "mode": "both", "provider": "eos", "protocol": "1.0", "maxPlayers": 6, "eosOwnership": "external", "eosProductId": "product-eos1", "sandboxId": "sandbox-eos1", "deploymentId": "deploy-eos1", "clientId": "client-eos1"}
				if mode == "integration-custom":
					build = {"product": "sdk-fixture", "mode": "multiplayer", "provider": "custom", "protocol": "1.0", "maxPlayers": 6}
				if SysOne.matches_multiplayer_build(snapshot, build) != (mode in ["integration-eos", "integration-custom"]):
					_fail("incorrect build match")
					return
				build["protocol"] = "other"
				if SysOne.matches_multiplayer_build(snapshot, build):
					_fail("mismatched protocol accepted")
					return
				if mode == "integration-eos":
					build["protocol"] = "1.0"
					build["deploymentId"] = "other-deploy"
					if SysOne.matches_multiplayer_build(snapshot, build):
						_fail("wrong deployment accepted")
						return
		if mode.begins_with("capture-"):
			var image := Image.create(16, 16, false, Image.FORMAT_RGBA8)
			image.fill(Color(0.2, 0.4, 0.8, 1))
			var accepted := await SysOne.submit_screenshot(image)
			if accepted != (mode == "capture-accept") or not SysOne.is_connected_to_launcher():
				_fail("capture result mismatch")
				return
			if not DirAccess.get_files_at(SysOne.get_save_directory()).is_empty():
				_fail("capture handoff not cleaned up")
				return
			print("SYSONE_GODOT_PASS " + expected)
			get_tree().quit(0)
			return
		if mode.begins_with("checkpoint-"):
			if not await _checkpoint_case(mode):
				_fail("checkpoint case failed: " + mode)
				return
			print("SYSONE_GODOT_PASS " + expected)
			get_tree().quit(0)
			return
		# Mock closes its listener after the last expected request.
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

func _checkpoint_case(mode: String) -> bool:
	var methods := await SysOne.discover_methods()
	if not ("session.poll" in methods and "session.saved" in methods and "session.restored" in methods):
		return false
	if mode == "checkpoint-disconnect":
		var failed := await SysOne.poll_save_session()
		return failed.get("ok") == false and SysOne.get_status() == "disconnected" and SysOne.get_context().is_empty()
	if mode == "checkpoint-invalid":
		var invalid := await SysOne.poll_save_session()
		if invalid.get("ok") != false or not SysOne.is_connected_to_launcher():
			return false
		var denied := await SysOne.poll_save_session()
		return denied.get("ok") == false and SysOne.is_connected_to_launcher()
	var initial := await SysOne.poll_save_session()
	if initial.get("ok") != true or initial.get("resumeSlot") != "previous" or initial.get("saveRequest") != "":
		return false
	if await SysOne.acknowledge_restore("wrong"):
		return false
	if not SysOne.is_connected_to_launcher() or not await SysOne.acknowledge_restore("previous"):
		return false
	if not await SysOne.signal_ready():
		return false
	var next := await SysOne.poll_save_session()
	if next.get("ok") != true or next.get("resumeSlot") != "" or next.get("saveRequest") != "b".repeat(32):
		return false
	var file := FileAccess.open(SysOne.get_save_directory().path_join("fixture-checkpoint.txt"), FileAccess.WRITE)
	if file == null:
		return false
	file.store_string("checkpoint-fixture")
	file.close()
	if not await SysOne.acknowledge_save(next.saveRequest, "main"):
		return false
	var final_state := await SysOne.poll_save_session()
	return final_state.get("ok") == true and final_state.get("saveRequest") == "" and final_state.get("resumeSlot") == ""
