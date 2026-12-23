extends SceneTree
## Render a known stack and check the pixels, not just the placement math.

const SIZE := Vector2i(640, 480)
const CONTACT := Vector2(320, 240)
const STRIP := "user://stack_picture.png"
const META := "user://stack_picture.json"
const BACKGROUND := Color(0.09, 0.1, 0.14, 1)


func _initialize() -> void:
	process_frame.connect(_run, CONNECT_ONE_SHOT)


func _run() -> void:
	if DisplayServer.get_name() == "headless":
		_finish("a real rendering driver is required; run under Xvfb in CI")
		return
	var args := OS.get_cmdline_user_args()
	var script_path := "res://sprite_stack.gd" if args.is_empty() else args[0]
	var script := load(script_path) as GDScript
	if script == null:
		_finish("could not load %s" % script_path)
		return
	if not _write_strip():
		_finish("could not write the test strip")
		return

	var viewport := SubViewport.new()
	viewport.size = SIZE
	viewport.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	RenderingServer.set_default_clear_color(BACKGROUND)
	root.add_child(viewport)
	var stack = script.new()
	stack.strip_path = STRIP
	stack.meta_path = META
	stack.pixel_scale = 8
	stack.spin = false
	stack.handle_input = false
	stack.position = CONTACT
	viewport.add_child(stack)
	if not stack.loaded:
		_finish(stack.load_error)
		return

	for quarter in range(4):
		stack.turn = quarter * PI / 2.0
		stack.queue_redraw()
		await RenderingServer.frame_post_draw
		var problem := _check_pixels(viewport.get_texture().get_image(), quarter)
		if not problem.is_empty():
			_finish(problem)
			return
	_finish("")


func _write_strip() -> bool:
	var image := Image.create(64, 10, false, Image.FORMAT_RGBA8)
	for z in range(8):
		var x := z * 8
		image.fill_rect(Rect2i(x, 0, 8, 10), Color.WHITE if z == 7 else Color.GREEN)
		if z != 7:
			image.fill_rect(Rect2i(x, 0, 8, 1), Color.BLUE)
			image.fill_rect(Rect2i(x, 9, 8, 1), Color.RED)
	if image.save_png(STRIP) != OK:
		return false
	var meta := FileAccess.open(META, FileAccess.WRITE)
	if meta == null:
		return false
	meta.store_string(JSON.stringify({"count": 8, "slice_w": 8, "slice_h": 10}))
	meta.close()
	return true


func _check_pixels(image: Image, quarter: int) -> String:
	var lo := SIZE
	var hi := Vector2i(-1, -1)
	var red := 0
	var blue := 0
	for y in range(image.get_height()):
		for x in range(image.get_width()):
			var c := image.get_pixel(x, y)
			if maxf(c.r, maxf(c.g, c.b)) < 0.8:
				continue
			lo = Vector2i(mini(lo.x, x), mini(lo.y, y))
			hi = Vector2i(maxi(hi.x, x), maxi(hi.y, y))
			if c.r > 0.9 and c.g < 0.1 and c.b < 0.1:
				red += 1
			if c.b > 0.9 and c.r < 0.1 and c.g < 0.1:
				blue += 1
	var size := hi - lo + Vector2i.ONE
	var centre_x := (lo.x + hi.x + 1) * 0.5
	var expected := Vector2i(64, 116) if quarter % 2 == 0 else Vector2i(80, 104)
	print("  %d deg: %s, centre x %.1f, red %d, blue %d" % [quarter * 90, size, centre_x, red, blue])
	if absi(size.x - expected.x) > 1 or absi(size.y - expected.y) > 1 or absf(centre_x - CONTACT.x) > 1.0:
		return "%d deg: expected bounds %s centered at x %.1f" % [quarter * 90, expected, CONTACT.x]
	if (quarter == 0 and red <= maxi(100, blue * 4)) or (quarter == 2 and blue <= maxi(100, red * 4)):
		return "%d deg: wrong face visible" % (quarter * 90)
	return ""


func _finish(problem: String) -> void:
	print("PICTURE: PASS" if problem.is_empty() else "PICTURE: FAIL: " + problem)
	quit(0 if problem.is_empty() else 1)
