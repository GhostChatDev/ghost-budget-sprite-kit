extends Node
## B6 scene smoke test, run as a normal headless game scene (NOT --script):
##   godot --headless --path . res://tests/smoke.tscn
## In this mode a runtime script error in any scene fails Godot's run with a
## non-zero exit, so "errors out" really fails. This script finds every .tscn,
## loads it, runs 30 frames, checks any stack node loaded, prints PASS/FAIL.

const SKIP_DIRS := [".godot", ".git", "build", "ghost-scratch", "tests"]
const FRAMES := 30

var fails: Array[String] = []


func _ready() -> void:
	_run()


func _find_scenes(dir_path: String) -> Array[String]:
	var out: Array[String] = []
	var dir := DirAccess.open(dir_path)
	if dir == null:
		return out
	dir.list_dir_begin()
	var name := dir.get_next()
	while name != "":
		if dir.current_is_dir():
			if not name in SKIP_DIRS and not name.begins_with("."):
				out.append_array(_find_scenes(dir_path.path_join(name)))
		elif name.ends_with(".tscn") and name != "smoke.tscn":
			out.append(dir_path.path_join(name))
		name = dir.get_next()
	dir.list_dir_end()
	return out


const MARKER := "SMOKE_RUN_MARKER"


func _engine_errors() -> Array[String]:
	## Headless Godot does not exit non-zero on a runtime script error, so read
	## the engine's own log and fail on any error logged after our start marker.
	var out: Array[String] = []
	if not FileAccess.file_exists("user://logs/godot.log"):
		return out
	var text := FileAccess.get_file_as_string("user://logs/godot.log")
	var at := text.rfind(MARKER)
	if at >= 0:
		text = text.substr(at)
	for line in text.split("\n"):
		var l := line.strip_edges()
		if l.contains("SCRIPT ERROR") or l.begins_with("ERROR:") or l.contains(" USER ERROR:"):
			if not l in out:
				out.append(l)
	return out


func _run() -> void:
	push_warning(MARKER)
	var scenes := _find_scenes("res://")
	scenes.sort()
	if scenes.is_empty():
		print("SMOKE: FAIL — no scenes found")
		get_tree().quit(1)
		return
	for path in scenes:
		var packed := ResourceLoader.load(path) as PackedScene
		if packed == null:
			fails.append("%s: did not load as a PackedScene" % path)
			continue
		var node := packed.instantiate()
		if node == null:
			fails.append("%s: instantiate() returned null" % path)
			continue
		add_child(node)
		for i in range(FRAMES):
			await get_tree().process_frame
		# The viewer scene: its stack must have read the real strip + JSON.
		var stack := node.get_node_or_null("stack")
		if stack != null and "loaded" in stack and not stack.loaded:
			fails.append("%s: stack not loaded (%s)" % [path, stack.load_error])
		print("scene OK: %s (%d frames)" % [path, FRAMES])
		node.queue_free()
		await get_tree().process_frame
	fails.append_array(_engine_errors())
	if fails.is_empty():
		print("SMOKE: PASS (%d scenes, 0 failed)" % scenes.size())
		get_tree().quit(0)
	else:
		for f in fails:
			print("SMOKE FAIL: " + f)
		print("SMOKE: FAIL (%d problems across %d scenes)" % [fails.size(), scenes.size()])
		get_tree().quit(1)
