extends Node2D
## The game scene: a floor, one walk-and-turn character, and a HUD with the
## strip's numbers. The slice count is printed once at start so a headless run
## shows which strip it really loaded.

@onready var hero = $hero
@onready var hud: Label = $ui/hud

const HELP := "left/right or A/D or stick = turn    up or W or stick forward = walk    touch: drag turns, hold walks"


func _ready() -> void:
	var stack = hero.get_node("stack")
	print("SpriteStack: %d slices of %dx%d  loaded=%s" % [stack.count, stack.slice_w, stack.slice_h, str(stack.loaded)])


func _process(_delta: float) -> void:
	var stack = hero.get_node("stack")
	var state := "walking" if hero.walking else "idle frame %d" % stack.idle_frame
	hud.text = "%s\n%d slices  %s  turn %6.1f deg" % [HELP, stack.count, state, rad_to_deg(stack.turn)]
	if not stack.loaded:
		hud.text += "\nNOT LOADED: %s" % stack.load_error


func _draw() -> void:
	var col := Color(0.18, 0.2, 0.26)
	for i in range(-8, 9):
		var x := float(i * 64)
		draw_line(Vector2(x, 220), Vector2(x, 420), col, 1.0)
	for j in range(0, 4):
		var y := 220.0 + j * 64.0
		draw_line(Vector2(-576, y), Vector2(576, y), col, 1.0)
