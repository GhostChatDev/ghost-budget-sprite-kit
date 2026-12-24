extends SceneTree
## Regression for the screen-space pivot and lift of a scaled sprite stack.

func _initialize() -> void:
	process_frame.connect(_check, CONNECT_ONE_SHOT)


func _check() -> void:
	var stack = preload("res://sprite_stack.gd").new()
	stack.slice_w = 8
	stack.slice_h = 10
	stack.count = 8
	stack.spacing = 1.0
	stack.squash = 0.75
	stack.loaded = true
	var centre := Vector2(4, 5)
	var fails := 0
	for scale_factor in [4, 8]:
		stack.pixel_scale = scale_factor
		for angle in [0.0, 0.3, 1.2, 2.5]:
			var plan: Array = stack.draw_plan(angle)
			var ground: Vector2 = plan[0]["xform"] * centre
			var top: Vector2 = plan[-1]["xform"] * centre
			var expected_top := Vector2(0, -(stack.count - 1) * scale_factor)
			if ground.length() > 0.01 or top.distance_to(expected_top) > 0.01:
				fails += 1
				printerr("scale %d, angle %.2f: ground %s, top %s (expected %s)" % [scale_factor, angle, ground, top, expected_top])
	stack.free()
	print("STACK SCALE: %s (%d failures)" % ["PASS" if fails == 0 else "FAIL", fails])
	quit(0 if fails == 0 else 1)
