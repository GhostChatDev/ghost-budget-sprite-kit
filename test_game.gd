extends SceneTree
## Headless test of the game scene (B5).
##
##   godot --headless --path . --script res://test_game.gd
##
## Loads game.tscn, prints the slice count, lets it run 120 real frames (turning and
## then walking, fed through the same tick() the real input uses), and checks that
## the idle shifts the strip by exactly one slice and wraps. Prints one GAME line:
## FAIL means the game is wrong, not the test.

var fails: int = 0
var checks: int = 0
var game: Node = null
var hero: Node2D = null
var stack: Node2D = null
var frames: int = 0
var frame_ms: Array = []
var last_us: int = 0
var start_pos: Vector2 = Vector2.ZERO
var start_turn: float = 0.0
var draws_at_start: int = 0


func ok(cond: bool, what: String) -> void:
	checks += 1
	if cond:
		print("  ok   %s" % what)
	else:
		fails += 1
		print("  FAIL %s" % what)


func _initialize() -> void:
	process_frame.connect(_start, CONNECT_ONE_SHOT)


func _start() -> void:
	var scene: PackedScene = load("res://game.tscn")
	ok(scene != null, "game.tscn loads")
	if scene == null:
		_finish()
		return
	game = scene.instantiate()
	root.add_child(game)
	hero = game.get_node("hero")
	stack = hero.get_node("stack")
	print("slice count: %d" % stack.count)
	ok(stack.loaded, "the stack loaded its strip (%s)" % stack.load_error)
	ok(stack.count == 64, "the slice count is 64, as hero_strip.json says")
	idle_checks()
	start_pos = hero.position
	start_turn = stack.turn
	draws_at_start = stack.draw_count
	last_us = Time.get_ticks_usec()
	process_frame.connect(_on_frame)


func idle_checks() -> void:
	print("idle")
	var n: int = stack.count
	stack.idle_frame = 0
	ok(stack.source_index(0) == 0, "idle frame 0: slot 0 shows slice 0")
	var f1: int = stack.step_idle()
	ok(f1 == 1 and stack.source_index(0) == 1, "idle frame 1: every slot shows the next slice (shift of exactly one)")
	ok(stack.source_index(5) == 6, "idle frame 1: slot 5 shows slice 6")
	ok(stack.source_index(n - 1) == 0, "idle frame 1: the last slot wraps to slice 0")
	var plan: Array = stack.draw_plan(0.0)
	var r0: Rect2 = plan[0]["rect"]
	var rl: Rect2 = plan[n - 1]["rect"]
	ok(is_equal_approx(r0.position.x, float(stack.slice_w)), "draw plan slot 0 reads from the second slice in the strip")
	ok(is_equal_approx(rl.position.x, 0.0), "draw plan last slot wraps to the first slice in the strip")
	var f2: int = stack.step_idle()
	ok(f2 == 2 and stack.source_index(0) == 2, "idle frame 2: shift of two")
	var f3: int = stack.step_idle()
	ok(f3 == 0 and stack.source_index(0) == 0, "after 3 idle frames it wraps back to frame 0")
	# The character's own timer drives it: 0.25 s per idle frame while nothing is pressed.
	stack.idle_frame = 0
	hero.idle_time = 0.0
	hero.tick(hero.idle_step * 1.01, 0.0, 0.0)
	ok(stack.idle_frame == 1, "standing still for one idle step moves to idle frame 1")
	hero.tick(hero.idle_step * 3.0, 0.0, 0.0)
	ok(stack.idle_frame == 1, "three more steps (a full loop) come back to frame 1")
	hero.tick(0.016, 1.0, 0.0)
	ok(stack.idle_frame == 0, "turning resets the idle to frame 0")


func _on_frame() -> void:
	var now := Time.get_ticks_usec()
	frame_ms.append((now - last_us) / 1000.0)
	last_us = now
	frames += 1
	# First 60 frames: turn right. Last 60: walk forward.
	if frames <= 60:
		hero.tick(1.0 / 60.0, 1.0, 0.0)
	else:
		hero.tick(1.0 / 60.0, 0.0, 1.0)
	if frames >= 120:
		process_frame.disconnect(_on_frame)
		finish_frames()


func finish_frames() -> void:
	print("frames")
	ok(frames == 120, "ran 120 frames")
	ok(not is_equal_approx(stack.turn, start_turn), "the character turned (%.2f -> %.2f rad)" % [start_turn, stack.turn])
	var walked: float = hero.position.distance_to(start_pos)
	# 60 frames at 70 px/s is at most 70 px (less: the floor squash shortens the up-down part).
	ok(walked > 20.0 and walked <= 71.0, "the character walked a sensible distance (%.1f px, 20 to 71)" % walked)
	ok(hero.moved_total > 20.0 and hero.moved_total <= 71.0, "moved_total matches (%.1f px)" % hero.moved_total)
	ok(stack.draw_count > draws_at_start, "the stack redrew while it ran (%d draws)" % (stack.draw_count - draws_at_start))
	var worst := 0.0
	var sum := 0.0
	for ms in frame_ms:
		worst = maxf(worst, ms)
		sum += ms
	print("frame time (headless, script cost only): mean %.2f ms, worst %.2f ms" % [sum / frame_ms.size(), worst])
	ok(sum / frame_ms.size() < 16.0, "mean frame time is under 16 ms")
	_finish()


func _finish() -> void:
	if game != null:
		game.queue_free()
	print("")
	print("GAME: %s (%d checks, %d failed)" % ["PASS" if fails == 0 else "FAIL", checks, fails])
	quit(0 if fails == 0 else 1)
