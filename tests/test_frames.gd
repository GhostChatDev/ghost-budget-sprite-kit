extends SceneTree
## Headless test for Step 6 multi-frame animation strips in sprite_stack.gd.
##
## godot --headless --path . --script res://tests/test_frames.gd

const STACK_SCRIPT := preload("res://sprite_stack.gd")

var failures: Array[String] = []
var checks: int = 0


func ok(cond: bool, what: String) -> void:
	checks += 1
	if not cond:
		failures.append(what)


func _initialize() -> void:
	call_deferred("_run")


func _run() -> void:
	var dir := "user://test_frames_tmp"
	DirAccess.make_dir_recursive_absolute(dir)

	# 1. Build a 2-frame strip: count=3, slice=4x5, strip=12x10.
	#    Row 0 (frame 0) is red; row 1 (frame 1) is green.
	var img := Image.create(12, 10, false, Image.FORMAT_RGBA8)
	img.fill_rect(Rect2i(0, 0, 12, 5), Color(1, 0, 0, 1))
	img.fill_rect(Rect2i(0, 5, 12, 5), Color(0, 1, 0, 1))
	var strip_path := dir + "/anim.png"
	var meta_path := dir + "/anim.json"
	ok(img.save_png(strip_path) == OK, "saved 2-frame test PNG")

	var meta := {
		"count": 3,
		"slice_w": 4,
		"slice_h": 5,
		"frames": 2,
		"fps": 4,
		"clips": {"walk": [0, 1]},
	}
	var f := FileAccess.open(meta_path, FileAccess.WRITE)
	f.store_string(JSON.stringify(meta))
	f.close()

	var stack := Node2D.new()
	stack.set_script(STACK_SCRIPT)
	stack.strip_path = strip_path
	stack.meta_path = meta_path
	stack.spin = false
	root.add_child(stack)

	ok(stack.loaded, "2-frame strip loaded (%s)" % stack.load_error)
	ok(stack.frames == 2, "frames read from JSON (got %d)" % stack.frames)
	ok(is_equal_approx(stack.fps, 4.0), "fps read from JSON (got %f)" % stack.fps)
	ok(stack.clips.has("walk"), "clips read from JSON")
	ok(stack.slice_rect(0) == Rect2(0, 0, 4, 5), "frame 0 reads the first row")

	ok(stack.play("walk"), "play('walk') returns true")
	ok(not stack.play("missing"), "play('missing') returns false")
	ok(stack.frame == 0, "walk starts on frame 0")

	stack.advance_anim(0.26)
	ok(stack.frame == 1, "advance_anim moves to frame 1 at 4 fps")
	ok(stack.slice_rect(0) == Rect2(0, 5, 4, 5), "frame 1 reads the second row")
	ok(stack.slice_rect(2) == Rect2(8, 5, 4, 5), "frame 1 slice 2 reads second row col 8")

	stack.advance_anim(0.26)
	ok(stack.frame == 0, "walk wraps back to frame 0")

	stack.frame = 1
	stack.stop()
	ok(stack.frame == 0 and stack.active_clip == "", "stop() returns to frame 0 and clears clip")

	# 2. Old JSON with no frames/fps/clips still loads cleanly as 1 frame.
	var old_img := Image.create(8, 5, false, Image.FORMAT_RGBA8)
	old_img.fill(Color(0, 0, 1, 1))
	var old_strip := dir + "/old.png"
	var old_meta := dir + "/old.json"
	ok(old_img.save_png(old_strip) == OK, "saved 1-frame legacy PNG")
	var of := FileAccess.open(old_meta, FileAccess.WRITE)
	of.store_string(JSON.stringify({"count": 2, "slice_w": 4, "slice_h": 5}))
	of.close()

	var old_stack := Node2D.new()
	old_stack.set_script(STACK_SCRIPT)
	old_stack.strip_path = old_strip
	old_stack.meta_path = old_meta
	old_stack.spin = false
	root.add_child(old_stack)

	ok(old_stack.loaded, "old strip with no frames field still loads (%s)" % old_stack.load_error)
	ok(old_stack.frames == 1, "old strip defaults to 1 frame")
	ok(is_equal_approx(old_stack.fps, 8.0), "old strip defaults to 8 fps")
	ok(old_stack.slice_rect(1) == Rect2(4, 0, 4, 5), "old strip reads row 0")

	# 3. Wrong height (not frames * slice_h) is refused.
	var bad_meta := dir + "/bad.json"
	var bf := FileAccess.open(bad_meta, FileAccess.WRITE)
	bf.store_string(JSON.stringify({"count": 3, "slice_w": 4, "slice_h": 5, "frames": 3}))
	bf.close()
	var bad_stack := Node2D.new()
	bad_stack.set_script(STACK_SCRIPT)
	bad_stack.strip_path = strip_path
	bad_stack.meta_path = bad_meta
	bad_stack.spin = false
	root.add_child(bad_stack)
	ok(not bad_stack.loaded, "strip with wrong height for frames is refused")

	if failures.is_empty():
		print("FRAMES_OK %d checks" % checks)
		quit(0)
	else:
		for msg in failures:
			printerr("FAIL: %s" % msg)
		quit(1)
