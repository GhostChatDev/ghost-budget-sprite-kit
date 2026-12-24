extends Node2D
## Our sprite stack: a horizontal strip of top-down slices, drawn bottom to top
## and spun about its centre.
##
## The whole renderer is the loop in _draw(). Each slice is drawn as its own
## quad: rotated by the same angle, squashed vertically for camera pitch, and
## lifted one pixel per slice. Nothing here is per-slice special-cased, so the
## same code draws any strip that follows the contract in the JSON beside it.
##
## Contract, read from the strip's JSON:
##   ROW 0 of the strip is the roof, the last row is the ground slice.
##   The strip is one row of slices, ground slice at the left edge.

const METRICS := {
	"squash": 0.75,   # camera pitch: 1.0 looks straight down, below 0.6 roofs flatten
	"spacing": 1.0,   # screen px lift per slice
}

@export var strip_path: String = "res://art/rover_strip.png"
@export var meta_path: String = "res://art/rover_strip.json"
@export var pixel_scale: int = 4         # whole-number upscale, so pixels stay crisp
                                         # (not "scale": Node2D already owns that name)
@export var turn_speed: float = 1.1      # radians a second when auto-spinning
@export var spin: bool = true
@export var handle_input: bool = true    # false when a character drives the stack
@export var idle_frames: int = 3         # length of the idle loop, in frames
@export var outline: bool = false        # 4-way black outline matching site/stack.js

var strip: Texture2D = null
var count: int = 0
var slice_w: int = 0
var slice_h: int = 0
var frames: int = 1
var fps: float = 8.0
var clips: Dictionary = {}
var frame: int = 0                       # current animation frame row (0 .. frames-1)
var active_clip: String = ""
var anim_time: float = 0.0
var squash: float = METRICS["squash"]
var spacing: float = METRICS["spacing"]
var min_scale: Variant = null
var turn: float = -0.6
var idle_frame: int = 0                  # 0 .. idle_frames-1: how far the strip is shifted down
var draw_count: int = 0                  # how many times _draw() ran (the headless test reads it)
var loaded: bool = false
var load_error: String = ""


func _ready() -> void:
	texture_filter = CanvasItem.TEXTURE_FILTER_NEAREST   # slices stay crisp, never blurry
	load_strip()


func load_strip() -> void:
	## Read the strip and its JSON. A strip whose width is not a whole number of
	## slices is refused here, so a re-exported strip can never silently slice
	## mid-frame: it fails loudly instead.
	load_error = ""
	loaded = false
	# An exported build remaps the PNG to a .ctex, so the raw path is gone from
	# the pack; ResourceLoader still knows it. Either one counts as "there".
	# In the editor a cached import can outlive a deleted source PNG, so there
	# the file on disk must really exist or the smoke test misses a lost strip.
	var in_pack := ResourceLoader.exists(strip_path) and OS.has_feature("template")
	if not FileAccess.file_exists(strip_path) and not in_pack:
		load_error = "no strip at %s" % strip_path
		push_error(load_error)
		return
	strip = load_texture(strip_path)
	if strip == null:
		load_error = "could not load %s" % strip_path
		push_error(load_error)
		return
	var meta := read_meta(meta_path)
	count = int(meta.get("count", 0))
	slice_w = int(meta.get("slice_w", 0))
	slice_h = int(meta.get("slice_h", 0))
	frames = maxi(int(meta.get("frames", 1)), 1)
	fps = maxf(float(meta.get("fps", 8.0)), 0.01)
	var raw_clips: Variant = meta.get("clips", {})
	clips = raw_clips if typeof(raw_clips) == TYPE_DICTIONARY else {}
	frame = 0
	active_clip = ""
	anim_time = 0.0
	squash = float(meta.get("squash", METRICS["squash"]))
	spacing = float(meta.get("spacing", METRICS["spacing"]))
	min_scale = meta.get("min_scale", null)
	if count <= 0 or slice_w <= 0 or slice_h <= 0:
		load_error = "strip JSON is missing count / slice_w / slice_h"
		push_error(load_error)
		return
	var expected_h := frames * slice_h
	if strip.get_width() != count * slice_w or strip.get_height() != expected_h:
		load_error = "strip is %dx%d, expected %dx%d" % [strip.get_width(), strip.get_height(), count * slice_w, expected_h]
		push_error(load_error)
		return
	if min_scale != null and typeof(min_scale) in [TYPE_INT, TYPE_FLOAT] and pixel_scale < int(min_scale):
		push_warning("thin parts disappear at %dx scale: draw this strip at %dx or more" % [pixel_scale, int(min_scale)])
	loaded = true
	queue_redraw()


func load_texture(path: String) -> Texture2D:
	## Load the strip as a texture. A fresh clone has no Godot import pass yet, so
	## the .import sidecar is missing and load() fails on a PNG that is right
	## there: fall back to reading the bytes and decoding them, then force
	## nearest-neighbour filtering so slices stay crisp.
	var res: Texture2D = null
	if ResourceLoader.exists(path):
		# A fresh clone has no .godot import yet. Skip load() then, because its
		# missing-import error would be logged even though the byte decoder works.
		if FileAccess.file_exists(path + ".import") or OS.has_feature("template"):
			var loaded_resource: Resource = load(path)
			if loaded_resource is Texture2D:
				res = loaded_resource
	if res == null:
		var bytes := FileAccess.get_file_as_bytes(path)
		if bytes.is_empty():
			return null
		var img := Image.new()
		if img.load_png_from_buffer(bytes) != OK:
			return null
		res = ImageTexture.create_from_image(img)
	return res


func read_meta(path: String) -> Dictionary:
	## Read the sidecar JSON, or an empty dictionary if there is not one.
	if not FileAccess.file_exists(path) and not ResourceLoader.exists(path):
		return {}
	var text := FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(text)
	if typeof(parsed) != TYPE_DICTIONARY:
		push_warning("could not read %s as JSON" % path)
		return {}
	return parsed


func _process(delta: float) -> void:
	var dirty := false
	if spin:
		turn = wrapf(turn + delta * turn_speed, -PI, PI)
		dirty = true
	if active_clip != "" and advance_anim(delta):
		dirty = true
	if dirty:
		queue_redraw()


func play(clip_name: String) -> bool:
	## Start looping a named clip from the strip JSON. Returns false if missing.
	if not clips.has(clip_name):
		return false
	var raw_frames: Variant = clips[clip_name]
	if typeof(raw_frames) != TYPE_ARRAY or (raw_frames as Array).is_empty():
		return false
	if active_clip == clip_name:
		return true
	active_clip = clip_name
	anim_time = 0.0
	frame = clampi(int((raw_frames as Array)[0]), 0, maxi(frames - 1, 0))
	queue_redraw()
	return true


func stop() -> void:
	## Stop clip playback and return to frame 0.
	if active_clip == "" and frame == 0 and anim_time == 0.0:
		return
	active_clip = ""
	anim_time = 0.0
	frame = 0
	queue_redraw()


func advance_anim(delta: float) -> bool:
	## Advance the active clip using delta time. Returns true if the frame changed.
	if active_clip == "" or not clips.has(active_clip) or fps <= 0.0:
		return false
	var seq: Array = clips[active_clip]
	if seq.is_empty():
		return false
	var step := 1.0 / fps
	anim_time += maxf(delta, 0.0)
	var idx := int(floor(anim_time / step)) % seq.size()
	var next_frame := clampi(int(seq[idx]), 0, maxi(frames - 1, 0))
	if next_frame != frame:
		frame = next_frame
		queue_redraw()
		return true
	return false


func slice_rect(z: int) -> Rect2:
	## Where slice z lives in the strip, as a pixel rectangle.
	## Columns run left to right (ground to roof); rows run top to bottom per frame.
	return Rect2(z * slice_w, frame * slice_h, slice_w, slice_h)


func source_index(z: int) -> int:
	## Which strip slice slot z shows. At idle frame 0 it is slot z itself. Each idle
	## frame squeezes the body: slot 0 always shows slice 0 (the feet stay on the
	## ground), every other slot z shows slice z + idle_frame, and the top slice
	## repeats at the top to fill the gap. It never wraps: the slice order only goes
	## up, the top slot always shows the top slice, and slice 0 shows only in slot 0,
	## so the feet can never appear above the head. The body "breathes" by a pixel
	## or two.
	if count <= 0 or z <= 0:
		return maxi(z, 0) if count <= 0 else 0
	return mini(z + idle_frame, count - 1)


func step_idle() -> int:
	## Go to the next idle frame (0, 1, 2, then back to 0). Returns the new frame.
	idle_frame = (idle_frame + 1) % maxi(idle_frames, 1)
	queue_redraw()
	return idle_frame


func reset_idle() -> void:
	if idle_frame != 0:
		idle_frame = 0
		queue_redraw()


func slice_transform(z: int, at: float) -> Transform2D:
	## The transform that places slice z for a stack turned by `at` radians.
	## Rotation happens about the slice centre, never about its top-left corner:
	## a corner pivot makes the stack wobble as it turns.
	var centre := Vector2(slice_w * 0.5, slice_h * 0.5)
	var to_origin := Transform2D(0.0, -centre)
	var spin_t := Transform2D(at, Vector2.ZERO)
	var pitch := Transform2D(Vector2(1, 0), Vector2(0, squash), Vector2(0, -roundf(z * spacing)))
	return pitch * spin_t * to_origin


func pivot() -> Vector2:
	## Ground contact point, in the node's own space.
	return Vector2.ZERO


func draw_plan(at: float) -> Array:
	## What _draw() will draw, as data: one entry per slice, with the source rect
	## in the strip and the matrix it lands at. Keeping the placement maths here
	## and not inside _draw() means the headless test can check the whole plan
	## (count, tiling, transforms) without a screen.
	var plan: Array = []
	if not loaded:
		return plan
	var to_screen := Transform2D(Vector2(pixel_scale, 0), Vector2(0, pixel_scale), pivot())
	for z in count:
		plan.append({"rect": slice_rect(source_index(z)), "xform": to_screen * slice_transform(z, at)})
	return plan


func _draw() -> void:
	draw_count += 1
	var slices := draw_plan(turn)
	if outline and strip != null:
		var offsets := [Vector2(-1, 0), Vector2(1, 0), Vector2(0, -1), Vector2(0, 1)]
		for off in offsets:
			var shift := Transform2D(0.0, off * float(pixel_scale))
			for item in slices:
				draw_set_transform_matrix(shift * item["xform"])
				draw_texture_rect_region(strip, Rect2(Vector2.ZERO, Vector2(slice_w, slice_h)), item["rect"], Color.BLACK)
	for item in slices:
		draw_set_transform_matrix(item["xform"])
		draw_texture_rect_region(strip, Rect2(Vector2.ZERO, Vector2(slice_w, slice_h)), item["rect"])
	draw_set_transform_matrix(Transform2D.IDENTITY)


func _unhandled_input(event: InputEvent) -> void:
	## Keyboard, controller and touch all turn the stack. All three work from the
	## first build, so no device is a second-class citizen.
	## A game scene turns handle_input off and drives the turn from its own character.
	if not handle_input:
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var key := (event as InputEventKey).keycode
		if key == KEY_LEFT:
			turn -= 0.18
			spin = false
		elif key == KEY_RIGHT:
			turn += 0.18
			spin = false
		elif key == KEY_SPACE:
			spin = not spin
		queue_redraw()
	elif event is InputEventJoypadMotion:
		var axis := (event as InputEventJoypadMotion).axis_value
		if absf(axis) > 0.2:
			turn = wrapf(turn + axis * 0.06, -PI, PI)
			spin = false
			queue_redraw()
	elif event is InputEventScreenDrag:
		turn = wrapf(turn + (event as InputEventScreenDrag).relative.x * 0.012, -PI, PI)
		spin = false
		queue_redraw()
	elif event is InputEventMouseMotion and ((event as InputEventMouseMotion).button_mask & MOUSE_BUTTON_MASK_LEFT) != 0:
		# A desktop/web mouse drag arrives as mouse motion, not ScreenDrag, so it
		# turns the stack here. A finger drag arrives twice: as ScreenDrag (above)
		# and as an emulated mouse motion that Godot makes from it (device id
		# DEVICE_ID_EMULATION). Counting both turned the stack double, so the
		# emulated copy is skipped. Same speed as touch.
		if (event as InputEventMouseMotion).device == InputEvent.DEVICE_ID_EMULATION:
			return
		turn = wrapf(turn + (event as InputEventMouseMotion).relative.x * 0.012, -PI, PI)
		spin = false
		queue_redraw()
