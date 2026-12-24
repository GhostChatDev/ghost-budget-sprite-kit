extends SceneTree
## Headless test of the slice maths and of the scene's strip contract.
##
##   godot --headless --path . --script res://test_sprite_stack.gd
##
## It checks the placement maths as numbers (no screen), then loads the real
## scene and real strip and checks the plan the viewer will draw. Prints one
## SMOKE line: FAIL means the game is wrong, not the test.

var fails: int = 0
var checks: int = 0


func ok(cond: bool, what: String) -> void:
	checks += 1
	if cond:
		print("  ok   %s" % what)
	else:
		fails += 1
		print("  FAIL %s" % what)


func near(a: float, b: float, tol: float = 0.001) -> bool:
	return absf(a - b) <= tol


func corners(t: Transform2D, w: int, h: int) -> PackedVector2Array:
	## The four corners of a w x h slice rect after transform t.
	return PackedVector2Array([
		t * Vector2(0, 0), t * Vector2(w, 0), t * Vector2(0, h), t * Vector2(w, h),
	])


func span(p: PackedVector2Array, axis: int) -> float:
	var lo := p[0][axis]
	var hi := lo
	for v in p:
		lo = minf(lo, v[axis])
		hi = maxf(hi, v[axis])
	return hi - lo


func _initialize() -> void:
	# A script main loop has not run a frame yet when _initialize is called, and
	# _ready() only fires once the tree processes: so the checks wait one frame.
	process_frame.connect(_on_first_frame, CONNECT_ONE_SHOT)


func _on_first_frame() -> void:
	run_checks()
	_finish()


func run_checks() -> void:
	var expected_slices: int = 16
	var script: GDScript = load("res://sprite_stack.gd")
	var s: Node2D = script.new()   # untyped access: these properties live on our script
	s.set("slice_w", 11)
	s.set("slice_h", 14)
	s.set("count", expected_slices)
	s.set("squash", 1.0)
	s.set("spacing", 1.0)

	print("slice maths")
	var flat := corners(s.call("slice_transform", 0, 0.0), 11, 14)
	ok(near(span(flat, 0), 11.0), "at 0 deg a slice is slice_w wide (11 px)")
	ok(near(span(flat, 1), 14.0), "at squash 1 it is slice_h tall (14 px)")

	var turned := corners(s.call("slice_transform", 0, PI * 0.5), 11, 14)
	ok(near(span(turned, 0), 14.0), "at 90 deg width and height swap (14 px)")
	ok(near(span(turned, 1), 11.0), "at 90 deg the other axis is slice_w (11 px)")

	s.set("squash", 0.75)
	var squashed := corners(s.call("slice_transform", 0, 0.0), 11, 14)
	ok(near(span(squashed, 1), 14.0 * 0.75), "squash 0.75 flattens height to 10.5 px")

	# The whole stack is as tall as the slice, plus one lift per slice above ground.
	var top := corners(s.call("slice_transform", expected_slices - 1, 0.0), 11, 14)
	var bottom := corners(s.call("slice_transform", 0, 0.0), 11, 14)
	var lo := top[0].y
	for v in top:
		lo = minf(lo, v.y)
	var hi := bottom[0].y
	for v in bottom:
		hi = maxf(hi, v.y)
	ok(near(hi - lo, 15.0 + 14.0 * 0.75), "stack height = (count-1)*spacing + slice_h*squash = 25.5 px")

	# Turning must not move the ground slice off the floor: the pivot is the centre.
	var mid := corners(s.call("slice_transform", 0, PI * 0.25), 11, 14)
	var cx := (mid[0].x + mid[1].x + mid[2].x + mid[3].x) * 0.25
	ok(near(cx, 0.0, 0.01), "the slice centre stays on x = 0 while it turns")
	s.free()

	print("strip contract")
	var scene: PackedScene = load("res://main.tscn")
	ok(scene != null, "main.tscn loads")
	if scene == null:
		_finish()
		return
	var main: Node = scene.instantiate()
	root.add_child(main)
	var stack: Node = main.get_node("stack")
	ok(stack.loaded, "the viewer loaded the strip (%s)" % stack.load_error)
	var metadata = JSON.parse_string(FileAccess.get_file_as_string(stack.meta_path))
	var expected_from_json: int = -1
	var expected_frames: int = 1
	if metadata is Dictionary:
		expected_from_json = int(metadata.get("count", -1))
		expected_frames = maxi(1, int(metadata.get("frames", 1)))
	ok(expected_from_json > 0, "strip JSON has a positive slice count (%d)" % expected_from_json)
	ok(stack.count == expected_from_json, "viewer count matches strip JSON (%d)" % expected_from_json)
	# The JSON names the strip's own size as well as its slice count. Both must
	# match the PNG that is really on disk, so a strip with the wrong number of
	# slices cannot pass just because the JSON was written from it.
	ok(metadata is Dictionary and stack.strip != null
			and int(metadata.get("strip_w", -1)) == stack.strip.get_width()
			and int(metadata.get("strip_h", -1)) == stack.strip.get_height(),
		"the JSON's strip size matches the PNG on disk (%dx%d)" % [stack.strip.get_width(), stack.strip.get_height()])
	ok(stack.strip != null and stack.strip.get_width() == stack.count * stack.slice_w,
		"strip width is count * slice_w = %d" % (stack.count * stack.slice_w))
	ok(stack.strip != null and stack.strip.get_height() == expected_frames * stack.slice_h,
		"strip height is frames * slice_h = %d" % (expected_frames * stack.slice_h))

	var plan: Array = stack.draw_plan(0.7)
	ok(plan.size() == stack.count, "draw plan has one entry per slice (%d)" % plan.size())
	var tiles := true
	var z := 0
	for item in plan:
		var r: Rect2 = item["rect"]
		if not (near(r.position.x, float(z * stack.slice_w)) and near(r.position.y, 0.0)
				and near(r.size.x, float(stack.slice_w)) and near(r.size.y, float(stack.slice_h))):
			tiles = false
		z += 1
	ok(tiles, "the source rects tile the strip left to right with no gap or overlap")
	if plan.size() > 0:
		var last: Rect2 = plan[plan.size() - 1]["rect"]
		ok(near(last.end.x, float(stack.strip.get_width())), "the last rect ends at the strip's right edge")

	main.queue_free()

	print("golden matrix contract")
	var golden_text := FileAccess.get_file_as_string("res://tests/plan_golden.json")
	var golden: Variant = JSON.parse_string(golden_text)
	ok(golden is Dictionary and golden.has("cases"), "plan_golden.json loads")
	if golden is Dictionary and golden.has("cases"):
		var script_g: GDScript = load("res://sprite_stack.gd")
		var gs: Node2D = script_g.new()
		var golden_ok := true
		for tc in golden["cases"]:
			var m: Dictionary = tc["meta"]
			gs.set("count", int(m["count"]))
			gs.set("slice_w", int(m["slice_w"]))
			gs.set("slice_h", int(m["slice_h"]))
			gs.set("squash", float(m["squash"]))
			gs.set("spacing", float(m["spacing"]))
			gs.set("frames", int(m["frames"]))
			gs.set("frame", int(tc["frame"]))
			gs.set("pixel_scale", int(tc["scale"]))
			gs.set("loaded", true)
			var gp: Array = gs.call("draw_plan", float(tc["turn"]))
			var entry: Dictionary = gp[int(tc["z"])]
			var rect: Rect2 = entry["rect"]
			var xf: Transform2D = entry["xform"]
			var ex: Dictionary = tc["expected"]
			var em: Array = ex["m"]
			if not (near(rect.position.x, float(ex["sx"])) and near(rect.position.y, float(ex["sy"]))
					and near(rect.size.x, float(ex["sw"])) and near(rect.size.y, float(ex["sh"]))
					and near(xf.x.x, float(em[0]), 0.002) and near(xf.x.y, float(em[1]), 0.002)
					and near(xf.y.x, float(em[2]), 0.002) and near(xf.y.y, float(em[3]), 0.002)
					and near(xf.origin.x, float(em[4]), 0.002) and near(xf.origin.y, float(em[5]), 0.002)):
				golden_ok = false
				print("    mismatch on %s" % tc["name"])
		ok(golden_ok, "all %d golden cases match sprite_stack.gd" % (golden["cases"] as Array).size())
		gs.free()


func _finish() -> void:
	print("")
	print("SMOKE: %s (%d checks, %d failed)" % ["PASS" if fails == 0 else "FAIL", checks, fails])
	quit(0 if fails == 0 else 1)
