// The moving target used for aim recordings. Shared by the game and the replay tool.
export const SECONDS = 60;
// Alternates six seconds still, six seconds moving. Units: fraction of the half-size of the area.
export function targetAt(t) {
  const block = Math.floor(t / 6), u = t - block * 6, spots = [[0, 0], [-0.6, -0.4], [0.55, 0.3], [0.1, -0.65], [-0.5, 0.5]], s = spots[(block >> 1) % spots.length], n = spots[((block >> 1) + 1) % spots.length];
  const k = block % 2 ? u / 6 : 0; return { x: s[0] + (n[0] - s[0]) * k, z: s[1] + (n[1] - s[1]) * k, moving: block % 2 === 1 };
}
