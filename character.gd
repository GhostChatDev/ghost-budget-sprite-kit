extends Node2D
## A walk-and-turn character made of one sprite stack (the child node "stack").
##
## Turn: turn_left / turn_right (arrows, A/D, left stick, or a touch drag).
## Walk: walk (up arrow, W, stick forward, gamepad button A, or a touch held down).
## Idle: when nothing is pressed, the stack's strip shifts by one slice every
## idle_step seconds (3 frames, then back to the first). One strip, any angle:
## nothing here is pre-rendered per angle.

@export var turn_rate: float = 2.4       # radians a second
@export var walk_speed: float = 70.0     # screen px a second
@export var idle_step: float = 0.25      # seconds per idle frame
@export var bounds: Rect2 = Rect2(-288, -40, 576, 120)   # where the feet may go, from the start spot

@onready var stack = $stack              # untyped: our stack script, read at runtime

var idle_time: float = 0.0
var walking: bool = false
var touch_turn: float = 0.0              # -1..1 from a touch drag this frame
var touch_walk: bool = false             # a finger is down
var moved_total: float = 0.0             # px walked so far (for the HUD and the test)
var home: Vector2 = Vector2.ZERO         # where the scene put us: bounds are measured from here


func _ready() -> void:
	home = position
	stack.spin = false
	stack.handle_input = false


func _process(delta: float) -> void:
	tick(delta, Input.get_axis("turn_left", "turn_right") + touch_turn,
			maxf(Input.get_action_strength("walk"), 1.0 if touch_walk else 0.0))
	touch_turn = 0.0


func tick(delta: float, turn_axis: float, walk_amount: float) -> void:
	## One step of the character. _process() feeds it the real input; the headless
	## test feeds it numbers, so both run exactly the same code.
	turn_axis = clampf(turn_axis, -1.0, 1.0)
	walking = walk_amount > 0.1
	if absf(turn_axis) > 0.01:
		stack.turn = wrapf(stack.turn + turn_axis * turn_rate * delta, -PI, PI)
		stack.queue_redraw()
	if walking:
		# Forward is the way the stack faces. The floor is seen at camera pitch,
		# so the sideways-up part of the move is squashed the same as the slices.
		var dir := Vector2.from_angle(stack.turn + PI / 2.0)
		var step := Vector2(dir.x, dir.y * stack.squash) * walk_speed * clampf(walk_amount, 0.0, 1.0) * delta
		var before := position
		position = Vector2(
			clampf(position.x + step.x, home.x + bounds.position.x, home.x + bounds.end.x),
			clampf(position.y + step.y, home.y + bounds.position.y, home.y + bounds.end.y))
		moved_total += before.distance_to(position)
	if walking or absf(turn_axis) > 0.01:
		idle_time = 0.0
		stack.reset_idle()
	else:
		idle_time += delta
		while idle_time >= idle_step:
			idle_time -= idle_step
			stack.step_idle()
	if walking and stack.clips.has("walk"):
		stack.play("walk")
	else:
		stack.stop()


func _unhandled_input(event: InputEvent) -> void:
	## Touch has no Input Map action: a drag turns, a finger held down walks.
	if event is InputEventScreenTouch:
		touch_walk = (event as InputEventScreenTouch).pressed
	elif event is InputEventScreenDrag:
		# Several drag events can arrive in one frame: add them (the clamp is in tick()).
		# Only the real touch event counts. Godot also sends a mouse-motion copy of the
		# same drag, and this script ignores mouse events, so a drag is counted once.
		touch_turn += (event as InputEventScreenDrag).relative.x * 0.15
