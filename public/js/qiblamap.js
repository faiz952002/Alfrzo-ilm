// The live picture inside the Qibla compass: a real map (NASA Blue Marble, free to use) around the reader's place.
// The map is an azimuthal (equal-area) one centred on the reader: from that point every direction on it is the true
// compass direction, so the line to Makkah has exactly the angle of the Qibla. All numbers are in units of the map's radius.
const RAD = Math.PI / 180;
export const MAP = '/img/qibla/world.webp';

// Where the reader and Makkah stand on the round map, and how much the map is enlarged (near places more, far ones less).
// The line between them always runs through the middle, so it also points at the mark on the ring.
export function layout(km, bearing) {
  const far = 2 * Math.sin(km / 6371.0088 / 2);                       // the distance to Makkah on the map, before enlarging
  const zoom = far >= .25 ? Math.max(.6, .84 / far) : Math.max(3.36, .5 / far), half = Math.min(.5, far * zoom / 2);
  const x = Math.sin(bearing * RAD), y = -Math.cos(bearing * RAD);
  return { zoom: half * 2 / far, me: [-x * half, -y * half], makkah: [x * half, y * half] };
}

let world = null;                                                       // the map's points, read once
function load() {
  return world ||= new Promise((ok, no) => {
    const im = new Image(); im.decoding = 'async'; im.onerror = no; im.src = MAP;
    im.onload = () => { try {
      const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      ok({ w: c.width, h: c.height, d: g.getImageData(0, 0, c.width, c.height).data });
    } catch (e) { no(e); } };
  }).catch(e => { world = null; throw e; });
}

// Draws the map around (lat, lng) on the canvas. Without the map (no internet on the first visit) the plain sea stays.
export async function drawMap(canvas, lat, lng, { zoom, me }) {
  const m = await load(), n = canvas.width, g = canvas.getContext('2d'), out = g.createImageData(n, n), o = out.data;
  const s0 = Math.sin(lat * RAD), c0 = Math.cos(lat * RAD), px = m.w / (2 * Math.PI), W = m.w, H = m.h, D = m.d;
  for (let j = 0, k = 0; j < n; j++) {
   if (j % 48 === 47) await new Promise(r => setTimeout(r));              // in small steps: the page stays quick on slow phones
   for (let i = 0; i < n; i++, k += 4) {
    const x = (i + .5) * 2 / n - 1, y = (j + .5) * 2 / n - 1, e = Math.sqrt(x * x + y * y);
    if (e > 1.01) continue;
    const X = (x - me[0]) / zoom, Y = (me[1] - y) / zoom, p = Math.min(Math.sqrt(X * X + Y * Y), 1.98) || 1e-9, c = 2 * Math.asin(p / 2), sc = Math.sin(c), cc = Math.cos(c);
    const q = Math.sqrt(X * X + Y * Y) || 1e-9, a = X / q, b = Y / q;    // the direction from the reader: east and north part
    const la = Math.asin(Math.max(-1, Math.min(1, cc * s0 + b * sc * c0))), lo = lng * RAD + Math.atan2(a * sc, c0 * cc - b * s0 * sc);
    let u = ((lo + Math.PI) * px - .5) % W; if (u < 0) u += W;
    const v = Math.max(0, Math.min(H - 1.001, (Math.PI / 2 - la) * px - .5)), u0 = u | 0, v0 = v | 0, fu = u - u0, fv = v - v0, u1 = (u0 + 1) % W;
    const A = (v0 * W + u0) * 4, B = (v0 * W + u1) * 4, C = A + W * 4, E = B + W * 4;
    const wa = (1 - fu) * (1 - fv), wb = fu * (1 - fv), wc = (1 - fu) * fv, we = fu * fv;
    let t = Math.max(0, (e - .7) / .3); t = t * t * (3 - 2 * t);       // darker and bluer towards the edge, like a globe
    const near = q > 1.8 ? Math.max(0, 1 - (q - 1.8) / .18) : 1, l = (1.1 - .6 * t) * (.12 + .88 * near);   // past the far side of the world: dark
    o[k] = (D[A] * wa + D[B] * wb + D[C] * wc + D[E] * we) * l; o[k + 1] = (D[A + 1] * wa + D[B + 1] * wb + D[C + 1] * wc + D[E + 1] * we) * l + 16 * t;
    o[k + 2] = (D[A + 2] * wa + D[B + 2] * wb + D[C + 2] * wc + D[E + 2] * we) * l + 34 * t; o[k + 3] = 255;
   }
  }
  if (canvas.isConnected) g.putImageData(out, 0, 0);
}
