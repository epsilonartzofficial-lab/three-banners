// Small pictures of units and structures for buttons and the roster.
// renderThumbs(defIds, size) -> Promise<Map<defId, dataURL>>. One small renderer is made per batch and thrown away after it.
// 'varn_tank|#ffb4a2' is the same machine in the paint of the second who flies that banner, see render/sides.js.
import * as THREE from 'three';
import { DEFS } from '../../data/units.js';
import { FACTIONS } from '../../data/factions.js';
import { modelGroup, poseGroup, previewMaterial } from './preview.js';

const done = new Map();          // `${id}@${size}` -> dataURL
let queue = Promise.resolve();   // batches run one after another, so there is never a second renderer
const SLICE = 14;                // ms of work before the page gets a frame
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

export function renderThumbs(defIds, size = 96) {
  const ids = [...new Set(defIds || [])], px = Math.max(16, Math.min(512, Math.round(size) || 96));
  const job = queue.then(() => batch(ids, px)).catch(e => { console.error('thumbs failed:', e); });
  queue = job;
  return job.then(() => new Map(ids.map(id => [id, done.get(`${id}@${px}`) || BLANK])));
}

async function batch(ids, px) {
  const todo = ids.filter(id => DEFS[id.split('|')[0]] && !done.has(`${id}@${px}`));
  if (!todo.length) return;
  const studio = openStudio(px);
  try {
    let mark = performance.now();
    for (const id of todo) {
      done.set(`${id}@${px}`, studio.shoot(...split(id)));
      if (performance.now() - mark > SLICE) { await breathe(); mark = performance.now(); }
    }
  } finally { studio.close(); }
}
const split = id => { const [def, paint] = id.split('|'); return [DEFS[def], paint || FACTIONS[DEFS[def].faction]?.color || '#999999']; };
// setTimeout alone is held back in a hidden tab; a message is not.
const breathe = () => new Promise(resolve => {
  const c = new MessageChannel();
  c.port1.onmessage = () => { c.port1.close(); resolve(); };
  c.port2.postMessage(0);
});

function openStudio(px) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(1);
  renderer.setSize(px, px, false);
  renderer.setClearColor(0x000000, 0);
  renderer.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.6)]; // slabs reach underground; leave that part out
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.5, 600);
  // warm key from the upper left, cool rim from behind
  const key = new THREE.DirectionalLight('#ffdcae', 3.6), rim = new THREE.DirectionalLight('#9fc4ff', 1.5);
  key.position.set(-1.1, 1.7, 1.3); rim.position.set(1.4, 0.9, -1.5);
  scene.add(key, rim, new THREE.HemisphereLight('#dfe8ee', '#6a5f50', 1.5));
  const materials = {}, corner = new THREE.Vector3(), box = new THREE.Box3();
  const el = 0.56, dir = new THREE.Vector3(0, Math.sin(el), Math.cos(el));

  return {
    shoot(def, paint) {
      const material = materials[paint] ||= previewMaterial(paint);
      const group = modelGroup(def.id, material);
      // three-quarter view, guns slightly raised, legs in mid stride
      poseGroup(group, 0.6, { walk: 0.7, moving: !!def.legs,
        aim: (def.weapons || []).map(w => ({ yaw: 0, pitch: w.arc === 'high' ? 0.7 : 0.06, recoil: 0 })) });
      group.rotation.y = -0.72;
      scene.add(group);
      group.updateMatrixWorld(true);
      box.makeEmpty();
      group.traverse(n => { if (n.isMesh) box.expandByObject(n); });
      box.min.y = Math.max(box.min.y, -0.6);
      frame(cam, box, dir, corner);
      renderer.render(scene, cam);
      scene.remove(group);
      return renderer.domElement.toDataURL('image/png');
    },
    close() {
      Object.values(materials).forEach(m => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

// Put the camera along dir so that the box fills the picture.
function frame(cam, box, dir, p) {
  const c = box.getCenter(new THREE.Vector3()), t = Math.tan(cam.fov * Math.PI / 360) * 0.95;
  cam.position.copy(c).add(dir); cam.lookAt(c); cam.updateMatrixWorld(true);
  const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, near = -1e9;
  for (let i = 0; i < 8; i++) {
    p.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
    const x = p.dot(right), y = p.dot(up);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
    near = Math.max(near, p.dot(dir));
  }
  // box corners stand outside the real outline, so aim for a little less than their full spread
  const dist = Math.max(x1 - x0, y1 - y0) * 0.46 / t + near * 0.45;
  c.addScaledVector(right, (x0 + x1) / 2).addScaledVector(up, (y0 + y1) / 2);
  cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c);
}
