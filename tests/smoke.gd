extends SceneTree
## B6 scene smoke test: find every .tscn in the project, load it, put it in the
## tree, run 30 frames, and fail loudly if any scene cannot load or errors out.
## Run: godot --headless --path . --script res://tests/smoke.gd

const SKIP_DIRS := [".godot", ".git", "build", "ghost-scratch", "tests"]
const FRAMES := 30

var fails: Array[String] = []


func _initialize() -> void:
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
		elif name.ends_with(".tscn"):
			out.append(dir_path.path_join(name))
		name = dir.get_next()
	dir.list_dir_end()
	return out


func _run() -> void:
	var scenes := _find_scenes("res://")
	scenes.sort()
	if scenes.is_empty():
		print("SMOKE: FAIL — no scenes found")
		quit(1)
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
		root.add_child(node)
		for i in range(FRAMES):
			await process_frame
		# The viewer scene: its stack must have read the real strip + JSON.
		var stack := node.get_node_or_null("stack")
		if stack != null and "loaded" in stack and not stack.loaded:
			fails.append("%s: stack not loaded (%s)" % [path, stack.load_error])
		print("scene OK: %s (%d frames)" % [path, FRAMES])
		node.queue_free()
		await process_frame
	if fails.is_empty():
		print("SMOKE: PASS (%d scenes, 0 failed)" % scenes.size())
		quit(0)
	else:
		for f in fails:
			print("SMOKE FAIL: " + f)
		print("SMOKE: FAIL (%d of %d scenes failed)" % [fails.size(), scenes.size()])
		quit(1)
