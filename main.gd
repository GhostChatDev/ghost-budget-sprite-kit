extends Node2D
## Sets the sprite stack down on a grid floor and puts the numbers on screen, so what
## you see while it spins can be checked against its JSON sidecar.

@onready var stack = $stack   # untyped: the node is our stack script, read at runtime
@onready var hud: Label = $ui/hud

const HELP := "drag / left-right arrows / stick = turn    space = auto-spin"


func _ready() -> void:
	hud.text = HELP


func _process(_delta: float) -> void:
	var state := "OK"
	if not stack.loaded:
		state = "NOT LOADED: %s" % stack.load_error
	var deg := rad_to_deg(stack.turn)
	hud.text = "%s\n%s\n%d slices %dx%d  squash %.2f  spacing %.2f  spin %s  turn %6.1f deg" % [
		HELP, state, stack.count, stack.slice_w, stack.slice_h,
		stack.squash, stack.spacing, str(stack.spin), deg,
	]


func _draw() -> void:
	## A 64 px floor grid, so the stack's ground contact point is easy to judge.
	draw_set_transform(stack.position)
	var col := Color(0.18, 0.2, 0.26)
	for i in range(-8, 9):
		var x := float(i * 64)
		draw_line(Vector2(x, -64), Vector2(x, 96), col, 1.0)
	for j in range(-1, 3):
		var y := float(j * 64)
		draw_line(Vector2(-576, y), Vector2(576, y), col, 1.0)
	draw_line(Vector2(-576, 0), Vector2(576, 0), Color(0.3, 0.34, 0.42), 1.0)
