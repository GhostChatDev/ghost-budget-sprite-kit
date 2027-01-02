// The painted fighters: finished files with a full body, painted light and all nine moves. Who made them and how is not here, only the files.
// Some have a second, lighter file for phones (`phone`): fewer triangles and one picture, the same bones and moves.
const one = (id, name, { phone } = {}) => ({ id, name, group: "painted", file: `./assets/painted/${id}.glb`, picture: `./assets/painted/${id}.webp`, ...(phone && { phone: `./assets/painted/${id}-phone.glb` }) });
export const PAINTED = [one("kick-fighter", "Kick fighter, painted", { phone: true }), one("monk-fighter", "Monk fighter, painted", { phone: true })];

/** In the file a move that goes round is called "walk-loop", so that Godot repeats it. Our stage calls it "walk". */
export function asShown(person) {
  const plain = (name) => name.replace(/-loop$/, ""), names = Object.keys(person.clips);
  return { ...person, clips: Object.fromEntries(names.map((n) => [plain(n), person.clips[n]])), report: { ...person.report, moves: names.map(plain) } };
}
