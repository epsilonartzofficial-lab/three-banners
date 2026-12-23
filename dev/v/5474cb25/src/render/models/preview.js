// Draws one model outside the battle: used by the build-button pictures and the model viewer.
// It follows the same attribute rules as the battle view: color mixed towards the team colour by `team`, lit up by `glow`.
import * as THREE from 'three';
import { getModel } from './index.js';

export function previewMaterial(teamColor) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 });
  m.userData.team = { value: new THREE.Color(teamColor) };
  m.onBeforeCompile = shader => {
    shader.uniforms.uTeam = m.userData.team;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float team;\nattribute float glow;\nvarying float vTeam;\nvarying float vGlow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTeam = team;\nvGlow = glow;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTeam;\nvarying float vTeam;\nvarying float vGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uTeam, vTeam);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow * 1.2;\ndiffuseColor.rgb *= 1.0 - vGlow * 0.75;');
  };
  m.customProgramCacheKey = () => 'tb-model-preview';
  return m;
}

// A group of nested meshes; userData.nodes lines up with model.parts.
export function modelGroup(defId, material) {
  const model = getModel(defId), group = new THREE.Group(), nodes = [];
  model.parts.forEach((p, i) => {
    const node = new THREE.Mesh(p.geometry, material);
    node.position.fromArray(p.pivot);
    node.castShadow = node.receiveShadow = true;
    (p.parent >= 0 ? nodes[p.parent] : group).add(node);
    nodes[i] = node;
  });
  group.userData = { model, nodes };
  return group;
}

// Pose the parts. t: seconds. pose: { walk (radians), aim: [{ yaw, pitch, recoil }], working }.
export function poseGroup(group, t, { walk = 0, aim = [], working = true, moving = true } = {}) {
  const { model, nodes } = group.userData;
  model.parts.forEach((p, i) => {
    const a = p.anim, n = nodes[i];
    if (!a) return;
    const w = a.weapon !== undefined ? aim[a.weapon] : null;
    if (a.type === 'yaw') n.rotation.y = w ? w.yaw : 0;
    else if (a.type === 'pitch') n.rotation.x = w ? -w.pitch : 0;
    else if (a.type === 'recoil') n.position.z = p.pivot[2] - (w ? w.recoil : 0) * a.dist;
    else if (a.type === 'spin') { if (a.when !== 'working' || working) n.rotation[a.axis] = t * a.speed % (Math.PI * 2); }
    else if (a.type === 'face') n.rotation.y = Math.sin(t * a.speed) * a.sway;
    else if (a.type === 'leg') {
      const k = walk + a.phase;
      n.rotation.x = moving ? -Math.sin(k) * a.swing : 0;
      n.position.y = p.pivot[1] + (moving ? Math.max(0, Math.cos(k)) * a.lift : 0);
    } else if (a.type === 'arm') n.rotation.x = moving ? -Math.sin(walk + a.phase) * a.swing : 0;
    else if (a.type === 'bob') n.position.y = p.pivot[1] + (a.when !== 'working' || working ? Math.sin(t * a.speed) * a.amp : 0);
  });
}
