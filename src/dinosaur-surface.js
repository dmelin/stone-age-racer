import * as T from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export function makeSpineCurve(parent, points, radius, count) {
  const bind = new T.CatmullRomCurve3(points);
  const curve = new T.CatmullRomCurve3(points);
  const tangent = new T.Vector3();
  const bones = Array.from({ length: count }, (_, i) => {
    const bone = new T.Bone();
    bind.getPoint(i / (count - 1), bone.position);
    parent.add(bone);
    return bone;
  });
  const directions = bones.map((_, i) => bind.getTangent(i / (count - 1)));
  const samples = bind.getPoints(14);
  const segments = samples.slice(0, -1).map((a, i) => {
    const b = samples[i + 1];
    const delta = b.clone().sub(a);
    return { a, delta, inverse: 1 / delta.lengthSq(), radius: radius(i / 14),
      slope: radius((i + 1) / 14) - radius(i / 14) };
  });
  return {
    bones,
    sample(x, y, z, result) {
      let distance = Infinity, progress = 0;
      for (let i = 0; i < segments.length; i++) {
        const { a, delta, inverse, radius: r, slope } = segments[i];
        const dx = x - a.x, dy = y - a.y, dz = z - a.z;
        const t = T.MathUtils.clamp((dx * delta.x + dy * delta.y + dz * delta.z) * inverse, 0, 1);
        const d = Math.hypot(dx - t * delta.x, dy - t * delta.y, dz - t * delta.z) - r - slope * t;
        if (d < distance) {
          distance = d;
          progress = (i + t) / segments.length;
          if (result) {
            result.y = a.y + t * delta.y;
            result.z = a.z + t * delta.z;
          }
        }
      }
      if (result) result.progress = progress;
      return distance;
    },
    pose(points) {
      curve.points = points;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        curve.getPoint(t, bones[i].position);
        curve.getTangent(t, tangent);
        bones[i].quaternion.setFromUnitVectors(directions[i], tangent);
      }
    }
  };
}

export function bindDinosaurSurface(root, torso, bodyGeometry, bodyMaterial, bones) {
  torso.updateMatrixWorld(true);
  const materials = [bodyMaterial];
  const parts = [bodyGeometry];
  const props = [];
  torso.traverse(object => { if (object.isMesh) props.push(object); });
  props.sort((a, b) => a.material.id - b.material.id);
  const normalMatrix = new T.Matrix3();
  for (const prop of props) {
    let owner = prop.parent;
    while (!owner.isBone) owner = owner.parent;
    const joint = bones.indexOf(owner);
    const raw = prop.geometry.index ? prop.geometry.toNonIndexed() : prop.geometry.clone();
    const points = raw.attributes.position;
    const rest = points.clone();
    const normals = raw.attributes.normal;
    const length = points.count;
    const indices = new Uint16Array(length * 4);
    const weights = new Float32Array(length * 4);
    const colors = raw.attributes.color ?? new T.BufferAttribute(new Float32Array(length * 3).fill(1), 3);
    for (let i = 0; i < length; i++) {
      indices[i * 4] = joint;
      weights[i * 4] = 1;
    }
    points.applyMatrix4(prop.matrixWorld);
    normals.applyNormalMatrix(normalMatrix.getNormalMatrix(prop.matrixWorld));
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', points);
    geo.setAttribute('hideRest', rest);
    geo.setAttribute('normal', normals);
    geo.setAttribute('color', colors);
    geo.setAttribute('skinIndex', new T.BufferAttribute(indices, 4));
    geo.setAttribute('skinWeight', new T.BufferAttribute(weights, 4));
    parts.push(geo);
    if (!materials.includes(prop.material)) materials.push(prop.material);
    prop.removeFromParent();
    prop.geometry.dispose();
    raw.dispose();
  }
  const merged = mergeGeometries(parts, true);
  for (let i = 0; i < props.length; i++) merged.groups[i + 1].materialIndex = materials.indexOf(props[i].material);
  for (let i = merged.groups.length - 1; i > 0; i--) {
    const current = merged.groups[i], prior = merged.groups[i - 1];
    if (current.materialIndex !== prior.materialIndex) continue;
    prior.count += current.count;
    merged.groups.splice(i, 1);
  }
  for (const part of parts) part.dispose();
  const geometry = mergeVertices(merged);
  merged.dispose();
  const mesh = new T.SkinnedMesh(geometry, materials);
  mesh.name = 'Infield grazer';
  mesh.add(torso);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  root.add(mesh);
  mesh.bind(new T.Skeleton(bones));
  return mesh;
}
