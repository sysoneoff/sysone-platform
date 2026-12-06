@tool
extends EditorPlugin

const AUTOLOAD_NAME = "SysOne"
const AUTOLOAD_PATH = "res://addons/sysone/sysone.gd"

func _enable_plugin() -> void:
	var existing = ProjectSettings.get_setting("autoload/" + AUTOLOAD_NAME, "")
	if existing == "":
		add_autoload_singleton(AUTOLOAD_NAME, AUTOLOAD_PATH)
	elif existing != "*" + AUTOLOAD_PATH:
		push_warning("SysOne SDK: autoload name already exists; no change made.")

func _disable_plugin() -> void:
	if ProjectSettings.get_setting("autoload/" + AUTOLOAD_NAME, "") == "*" + AUTOLOAD_PATH:
		remove_autoload_singleton(AUTOLOAD_NAME)
