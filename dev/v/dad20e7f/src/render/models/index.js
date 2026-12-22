// getModel(defId) -> { parts, height, radius, muzzles, bounds, tool }, built once and kept.
// bounds: real extents at rest. tool: { part, x, y, z } where a builder's beam starts, or null.
// Geometry attributes: position, normal, color (linear rgb, shade baked in), team (0..1), glow (0..1). Indexed.
import * as THREE from 'three';
import { buildRaw } from './registry.js';

const cache = new Map();

export function getModel(defId) {
  let model = cache.get(defId);
  if (model) return model;
  const raw = buildRaw(defId);
  model = {
    height: raw.height, radius: raw.radius, muzzles: raw.muzzles, bounds: raw.bounds, tool: raw.tool,
    parts: raw.parts.map(p => ({ name: p.name, geometry: toGeometry(p), parent: p.parent, pivot: p.pivot, anim: p.anim })),
  };
  cache.set(defId, model);
  return model;
}

function toGeometry(p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(p.color, 3));
  g.setAttribute('team', new THREE.BufferAttribute(p.team, 1));
  g.setAttribute('glow', new THREE.BufferAttribute(p.glow, 1));
  g.setIndex(new THREE.BufferAttribute(p.index, 1));
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
