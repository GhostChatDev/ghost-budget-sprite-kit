// Three.js preview scene for named recipe parts (local vendor copy, no CDN).
import * as THREE from "./vendor/three/three.bundle.min.js";
import { colourHex } from "./recipe-voxels.js";
import { fitApart, screenBoxes } from "./viewer-fit.mjs";
import { partGeometry, mergeGeometry } from "./part-geometry.mjs";
import { clayMesh } from "./clay-mesh.mjs";
import { animeMaterial, createDots, inkLine } from "./look-paint.js";
import { bareOf, createBrushView } from "./brush-view.mjs";
import { addGestures } from "./stage-touch.js";

export { partGeometry };

// `onTap(name, event)` is called for a tap on the model (null beside it); a drag turns, never taps.
// `onRender()` is called after each new picture. `stage` is the hero pages' look: a see-through
// picture over their dark backdrop, a soft floor and a closer camera.
export function createViewer(canvas, { onTap, onRender, stage = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: stage, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const backdrop = new THREE.Color(stage ? "#1d3d3f" : "#eef0e8");
  if (!stage) scene.background = backdrop;
  const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 200);

  const hemi = new THREE.HemisphereLight("#ffffff", "#d6d9cc", 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff8ec", 2.1);
  sun.position.set(18, 34, 24);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.001;
  sun.shadow.normalBias = 0.35;
  sun.shadow.camera.left = -30; sun.shadow.camera.right = 30;
  sun.shadow.camera.top = 30; sun.shadow.camera.bottom = -30;
  scene.add(sun);
  const fill = new THREE.DirectionalLight("#e8f0ff", 0.6);
  fill.position.set(-20, 14, -18);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(300, 300),
    new THREE.ShadowMaterial({ color: "#2b362d", opacity: 0.22 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  if (stage) { // the sun higher for a short, gentle shadow, on a pool of light
    sun.position.set(9, 40, 16);
    ground.material.color.set("#000000");
    ground.material.opacity = 0.3;
  }
  const floor = stage ? floorLight() : null;

  const pivot = new THREE.Group();
  scene.add(pivot);
  const state = { parts: [], palette: {}, heightCm: 8, yaw: -0.55, pitch: 0.38, span: 20, zoom: 1, room: 1.45, dirty: true };

  let dots = null;
  /** One picture of the scene, in the paint of this look. */
  function draw() {
    if (state.paint?.kind !== "pixels") return renderer.render(scene, camera);
    dots ||= createDots(THREE);
    return dots.draw(renderer, scene, camera, state.paint.dots);
  }

  function resize() {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      renderer.setSize(w, h, false);
      state.dirty = true;
    }
    if (camera.aspect !== w / h) { // only a change is worth a new picture
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      state.dirty = true;
    }
  }

  function floorLight() {
    const size = 128, c = Object.assign(document.createElement("canvas"), { width: size, height: size });
    const ctx = c.getContext("2d"), fade = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, "rgba(120,190,180,0.42)");
    fade.addColorStop(1, "rgba(120,190,180,0)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, size, size);
    const disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    disc.rotation.x = -Math.PI / 2;
    disc.position.y = -0.02;
    scene.add(disc);
    return disc;
  }

  let clay = null; // a clay hero stands where the parts are, and hides them
  /** Show a clay hero (from clay-worker.js) in place of the parts of the last setModel, or the parts again (null). */
  function setClay(made) {
    if (clay) { scene.remove(clay.group); clay.dispose(); }
    clay = made ? clayMesh(THREE, made) : null;
    pivot.visible = !clay;
    if (clay) {
      clay.group.scale.setScalar(1 / state.unit);
      clay.group.position.copy(state.centre).negate();
      scene.add(clay.group);
      if (state.moment) clay.pose(...state.moment);
    }
    state.dirty = true;
  }
  const paintClay = (pictures) => { clay?.paint(pictures); state.dirty = true; };

  function clearParts() {
    setClay(null);
    for (const m of [...pivot.children]) {
      m.children.forEach((line) => line.material.dispose());
      m.geometry.dispose();
      m.material.dispose();
      pivot.remove(m);
    }
  }

  const brushes = createBrushView(THREE, { pivot, state, touched: () => { state.dirty = true; } });

  // `keepView` swaps the shapes without turning the model back.
  function setModel(parts, recipe, { keepView = false } = {}) {
    clearParts();
    [state.posed, state.apart, state.unit, state.moment] = [false, {}, recipe.unit || 1, null];
    state.palette = recipe.palette || {};
    state.paint = recipe.paint || null;
    state.drawn = recipe;
    const anime = state.paint?.kind === "anime", toon = anime || state.paint?.toon;
    const named = new Map(); // one mesh, and one draw, for each part name
    // (A voxel part brings its faces with its first shape; its other shapes are only for saving.)
    for (const p of parts) if (!p.drawn || p.faces) named.set(p.name, [...(named.get(p.name) || []), p]);
    state.parts = [...named.values()].map(([first]) => ({ name: first.name, colour: first.colour, solid: first.solid }));
    const boxes = [], bares = [];
    const geos = [...named.values()].map((shapes) => {
      const g = shapes.length > 1 ? mergeGeometry(THREE, shapes, state.palette) : partGeometry(THREE, shapes[0]);
      if (recipe.brush) bares.push(bareOf(g, shapes, state.palette)); // before paint, for the brush
      if (recipe.unit) g.scale(1 / recipe.unit, 1 / recipe.unit, 1 / recipe.unit); // block cells are finer
      g.computeBoundingBox();
      boxes.push(g.boundingBox);
      return g;
    });
    const all = new THREE.Box3();
    boxes.forEach((b) => all.union(b));
    const size = all.getSize(new THREE.Vector3());
    const centre = all.getCenter(new THREE.Vector3());
    state.span = Math.max(Math.hypot(size.x, size.z) * 0.85, size.y * 1.05, 1);
    state.midY = size.y * (stage ? 0.48 : 0.45);
    floor?.scale.setScalar(state.span * 1.5);
    state.centre = new THREE.Vector3(centre.x, all.min.y, centre.z); // what the shapes were moved by
    geos.forEach((g, i) => {
      const p = state.parts[i];
      if (!p || g.attributes.position.count === 0) { g.dispose(); return; }
      g.translate(-centre.x, -all.min.y, -centre.z);
      const painted = Boolean(g.getAttribute("color")); // several colours in one part
      const mat = (toon ? (o) => animeMaterial(THREE, { ...o, face: /^(head$|eye_|mouth$)/.test(p.name) }) : (o) => new THREE.MeshStandardMaterial(o))({
        color: new THREE.Color(painted ? "#ffffff" : colourHex(p.colour, state.palette)),
        vertexColors: painted,
        roughness: recipe.shine ?? (recipe.unit ? 0.62 : 0.78), metalness: 0.02,
      });
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = p.name;
      mesh.userData.bare = bares[i];
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (anime && !/^(eye_|mouth$)/.test(p.name)) mesh.add(inkLine(THREE, g, 0.3 / (recipe.unit || 1)));
      pivot.add(mesh);
    });
    if (recipe.brush) brushes.layAll();
    if (!keepView) {
      state.yaw = -0.55;
      state.pitch = 0.38;
      state.zoom = 1;
    }
    resize();
    state.dirty = true;
  }

  function recolourPart(name, hex) {
    for (const mesh of pivot.children) {
      if (mesh.name === name) {
        mesh.material.color.set(hex);
        mesh.userData.hex = hex;
      }
    }
    for (const p of state.parts) if (p.name === name) p.colour = hex;
    state.dirty = true;
  }

  function placeCamera() {
    const s = state.span;
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    // On the stage the hero is near; a narrow one steps back until its arms fit.
    let dist = stage ? s * 1.9 * Math.max(1, 0.87 / camera.aspect) : s * (window.innerWidth < 700 ? 2.45 : 2.15);
    let ty = state.midY ?? s * 0.4;
    if (state.posed) { // one steady view for a whole move, with room for a jump or a raised blade
      dist *= stage ? state.room : 1.18;
      if (stage) ty += s * 0.1;
    }
    else if (pivot.children.some((m) => m.position.lengthSq() > 0)) {
      ({ midY: ty, dist } = fitApart(pivot.children, camera, state.yaw, state.pitch, { midY: ty, dist }));
    }
    dist /= state.zoom;
    camera.position.set(Math.sin(state.yaw) * cp * dist, ty + sp * dist, Math.cos(state.yaw) * cp * dist);
    camera.lookAt(0, ty, 0);
  }

  canvas.addEventListener("webglcontextrestored", () => { state.dirty = true; }); // the browser took the picture away and gave the stage back

  function frame() {
    resize();
    if (!state.dirty) return;
    state.dirty = false;
    pivot.rotation.set(0, 0, 0);
    placeCamera();
    draw();
    onRender?.();
  }

  /** Move parts from their places: { name: [x, y, z] } in recipe coordinates. */
  function setOffsets(moves) {
    state.apart = moves;
    for (const mesh of pivot.children) {
      const [x, y, z] = moves[mesh.name] || [0, 0, 0];
      mesh.position.set(x, z, y);
    }
    state.dirty = true;
  }

  /** Stand in a pose: `transforms` from rig.js by joint, `of` says each part's joint; null stands still. */
  /** How far the stage steps back while a move plays: little for a walk, more for a jump. */
  const setRoom = (room) => { state.room = room; state.dirty = true; };

  function setPose(transforms, of, unit = 1, moment = null) {
    state.moment = moment; // [move, t]: a clay hero has poses of its own
    clay?.pose(...(moment || ["", 0]));
    const turned = new THREE.Matrix4();
    state.posed = Boolean(transforms);
    for (const mesh of pivot.children) {
      const joint = transforms?.[of[mesh.name]];
      mesh.quaternion.identity();
      const [x, y, z] = (!transforms && state.apart[mesh.name]) || [0, 0, 0];
      mesh.position.set(x, z, y); // standing still keeps the pieces where the slider put them
      if (!joint) continue;
      const [a, b, c] = joint.m;
      mesh.quaternion.setFromRotationMatrix(turned.set(...a, 0, ...b, 0, ...c, 0, 0, 0, 0, 1));
      mesh.position.copy(state.centre).applyQuaternion(mesh.quaternion).sub(state.centre)
        .add(new THREE.Vector3(...joint.t).divideScalar(unit));
    }
    state.dirty = true;
  }

  const trail = new THREE.Mesh(new THREE.BufferGeometry(),
    new THREE.MeshBasicMaterial({ color: "#eafffb", transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }));
  trail.frustumCulled = false;
  trail.visible = false;
  scene.add(trail);
  /** A ribbon through [[inner, outer], ...] points of the drawn recipe: the shape of a blow. */
  function setTrail(pairs, unit = 1) {
    if (!pairs.length && !trail.visible) return;
    const at = (p) => [p[0] / unit - state.centre.x, p[1] / unit - state.centre.y, p[2] / unit - state.centre.z];
    const corners = pairs.slice(1).flatMap(([c, d], i) => {
      const [a, b] = pairs[i];
      return [a, b, d, a, d, c].flatMap(at);
    });
    trail.geometry.setAttribute("position", new THREE.Float32BufferAttribute(corners, 3));
    trail.visible = pairs.length > 1;
    state.dirty = true;
  }

  /** One square picture of the hero from `yaw`, with nothing under it: { canvas, foot, scale }. */
  function capture(size, yaw, pitch = 0.5, reach = 2.8, above = 0.08) {
    const ratio = renderer.getPixelRatio(), under = [ground, floor].filter(Boolean);
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    under.forEach((m) => { m.visible = false; });
    const dist = state.span * reach, y = state.midY + state.span * above; // room above for a jump or a raised blade
    camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(0, y, 0);
    draw();
    const out = Object.assign(document.createElement("canvas"), { width: size, height: size });
    out.getContext("2d").drawImage(renderer.domElement, 0, 0);
    const feet = new THREE.Vector3(0, 0, 0).project(camera);
    under.forEach((m) => { m.visible = true; });
    renderer.setPixelRatio(ratio); // the next frame puts the stage back to its size
    state.dirty = true;
    return { canvas: out, foot: [Math.round(((feet.x + 1) / 2) * size), Math.round(((1 - feet.y) / 2) * size)], scale: size / (2 * dist * Math.tan((camera.fov * Math.PI) / 360)) };
  }

  /**
   * How far back `capture` must stand so the hero, as posed now, stays inside the picture from each of
   * `yaws`: `reach` if that is enough, else a step or more further.
   */
  function reachFor(yaws, reach = 2.8, pitch = 0.5, above = 0.08) {
    scene.updateMatrixWorld();
    const point = new THREE.Vector3(), aspect = camera.aspect, shapes = [...pivot.children, ...(trail.visible ? [trail] : [])];
    // The box round each part is tried first; only a box that pokes out has its own points looked at.
    const boxes = shapes.map((mesh) => {
      if (mesh === trail) mesh.geometry.computeBoundingBox();
      const { min, max } = mesh.geometry.boundingBox;
      return Array.from({ length: 8 }, (_, n) => new THREE.Vector3(n & 1 ? max.x : min.x, n & 2 ? max.y : min.y, n & 4 ? max.z : min.z).applyMatrix4(mesh.matrixWorld));
    });
    const seen = (v) => { point.copy(v).project(camera); return Math.abs(point.x) < 0.97 && Math.abs(point.y) < 0.97; };
    const whole = (mesh) => {
      const at = mesh.geometry.attributes.position, v = new THREE.Vector3();
      for (let n = 0; n < at.count; n += 1) if (!seen(v.fromBufferAttribute(at, n).applyMatrix4(mesh.matrixWorld))) return false;
      return true;
    };
    const inside = (far) => yaws.every((yaw) => {
      const dist = state.span * far, y = state.midY + state.span * above;
      camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
      camera.lookAt(0, y, 0);
      camera.updateMatrixWorld();
      return boxes.every((corners, n) => corners.every(seen) || whole(shapes[n]));
    });
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    while (reach < 6 && !inside(reach)) reach += 0.2;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    state.dirty = true;
    return reach;
  }

  /** Where each part is on the screen now, in pixels of the canvas as shown. */
  function boxes() {
    resize(); // never draws: onRender may ask for the boxes
    placeCamera();
    camera.updateMatrixWorld();
    return screenBoxes(THREE, pivot.children, camera, canvas.clientWidth, canvas.clientHeight);
  }

  const ray = new THREE.Raycaster();
  /** The name of the part at this place on the screen (client x, y), or null. */
  function pick(x, y) {
    frame();
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), camera);
    return ray.intersectObjects(pivot.children)[0]?.object.name ?? null;
  }

  /** What is under this place of the screen, for the paintbrush, or null beside the hero. */
  function spotAt(x, y) {
    frame();
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), camera);
    const [hit] = ray.intersectObjects(pivot.children, false);
    return hit ? brushes.under(hit) : null;
  }
  /** Lay the paint on the hero again: all of it, or only the parts with these names. `brush` changes to another paint. */
  function layPaint(brush, names) {
    if (brush) state.drawn = { ...state.drawn, brush };
    brushes.layAll(names);
  }
  let hand = null; // the paintbrush while someone paints: { down(x, y), move, up, cancel }

  /** Light up these parts: they keep their colour and the others fade. An empty list: all as before. */
  function highlight(names) {
    for (const mesh of pivot.children) {
      for (const old of [...mesh.children]) { old.material.dispose(); mesh.remove(old); }
      if (names.includes(mesh.name)) mesh.add(outline(mesh.geometry));
      mesh.userData.hex ??= `#${mesh.material.color.getHexString()}`;
      mesh.material.color.set(mesh.userData.hex);
      mesh.material.emissive.set("#000000");
      if (!names.length || names.includes(mesh.name)) continue;
      if (!mesh.material.vertexColors) mesh.material.color.lerp(backdrop, 0.55);
      else { // the colours are in the corners: dim them and lift them toward the backdrop
        mesh.material.color.multiplyScalar(0.45);
        mesh.material.emissive.copy(backdrop).multiplyScalar(0.55);
      }
    }
    state.dirty = true;
  }

  // The same shape a little bigger, seen from inside: a line round the part.
  function outline(geometry) {
    const { min, max } = geometry.boundingBox, edge = 0.22;
    const line = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: "#ffd76a", side: THREE.BackSide }));
    for (const axis of ["x", "y", "z"]) {
      const size = max[axis] - min[axis] || 1;
      line.scale[axis] = (size + edge * 2) / size;
      line.position[axis] = ((min[axis] + max[axis]) / 2) * (1 - line.scale[axis]);
    }
    return line;
  }

  function turnBy(yaw, pitch) {
    state.yaw += yaw;
    state.pitch = Math.max(0.12, Math.min(0.95, state.pitch + pitch));
    state.dirty = true;
  }

  function zoomBy(factor) {
    state.zoom = Math.max(0.6, Math.min(2.4, state.zoom * factor));
    state.dirty = true;
  }

  /** Back to the view a new hero is shown in. */
  function home() {
    Object.assign(state, { yaw: -0.55, pitch: 0.38, zoom: 1, dirty: true });
  }

  addGestures(canvas, { turnBy, zoomBy, home, tap: onTap && ((x, y, e) => onTap(pick(x, y), e)), hand: () => hand });
  window.addEventListener("resize", () => { state.dirty = true; });
  const loop = () => { frame(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);

  /** A square picture of the model from `yaw` and `pitch`, however wide the stage is. */
  function snapshot(targetCanvas, yaw = state.yaw, pitch = state.pitch) {
    const size = targetCanvas.width, ratio = renderer.getPixelRatio(), was = [state.yaw, state.pitch, state.zoom];
    renderer.setPixelRatio(1);
    renderer.setSize(size, size, false);
    camera.aspect = 1;
    camera.updateProjectionMatrix();
    [state.yaw, state.pitch, state.zoom] = [yaw, pitch, 1];
    placeCamera();
    draw();
    targetCanvas.getContext("2d").drawImage(renderer.domElement, 0, 0);
    [state.yaw, state.pitch, state.zoom] = was;
    renderer.setPixelRatio(ratio); // the next frame puts the stage back to its size
    state.dirty = true;
  }

  // Render from an explicit azimuth (yaw) and elevation (pitch in radians) into a target canvas.
  function renderAt(targetCanvas, yaw, pitch) {
    resize();
    state.dirty = false;
    const prevYaw = state.yaw, prevPitch = state.pitch;
    state.yaw = yaw; state.pitch = pitch;
    pivot.rotation.set(0, 0, 0);
    placeCamera();
    state.yaw = prevYaw; state.pitch = prevPitch;
    draw();
    const ctx = targetCanvas.getContext("2d");
    ctx.fillStyle = "#eef0e8";
    ctx.fillRect(0, 0, targetCanvas.width, targetCanvas.height);
    ctx.drawImage(renderer.domElement, 0, 0, targetCanvas.width, targetCanvas.height);
  }

  return { setModel, setClay, paintClay, recolourPart, snapshot, frame, renderAt, pick, highlight, turnBy, zoomBy, home, setOffsets, setPose, setRoom, setTrail, capture, reachFor, boxes, spotAt, layPaint, touch: brushes.touch, setHand: (next) => { hand = next; } };
}
