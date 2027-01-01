import * as T from 'three';

export function makeBoulderGeometry({ position, size, tilt, detail, moss }, random) {
  const geometry = new T.IcosahedronGeometry(1, moss ? Math.max(detail, 6) : detail);
  const points = geometry.attributes.position;
  const smoothNormals = geometry.attributes.normal.clone();
  const colors = new Float32Array(points.count * 3);
  const tint = new T.Color(), mossTint = new T.Color();
  const mossLight = new T.Color(0x839249);
  const base = .82 + random() * .28;
  const phase = random() * Math.PI * 2;
  for (let i = 0; i < points.count; i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const bulge = 1 + .13 * Math.sin(x * 3.7 + z * 2.8 + phase) * Math.cos(y * 3.8 - z * 2.1)
      + .055 * Math.cos(x * 7.3 + y * 5.4 - z * 5.2 + phase);
    points.setXYZ(i, x * bulge, y * bulge + x * z * .12, z * bulge);
    const seam = Math.sin(y * 8.5 + x * 1.9 + phase);
    tint.set(0x9b947e).multiplyScalar(base + seam * .055 + (bulge - 1) * .32);
    if (moss) {
      const patches = Math.sin(x * 5.3 + y * 3.9 + phase) * Math.cos(z * 5.7 - y * 2.9)
        + .27 * Math.sin(x * 17 + z * 13 + y * 19);
      const cover = T.MathUtils.smoothstep(y * .67 + patches * .67, .23, .63);
      mossTint.set(0x53652e).lerp(mossLight, T.MathUtils.smoothstep(patches, -.3, 1));
      tint.lerp(mossTint, cover);
    }
    tint.toArray(colors, i * 3);
  }
  geometry.computeVertexNormals();
  const normals = geometry.attributes.normal;
  const softened = new T.Vector3(), radial = new T.Vector3();
  for (let i = 0; i < normals.count; i++) {
    softened.fromBufferAttribute(normals, i).lerp(radial.fromBufferAttribute(smoothNormals, i), .57).normalize();
    normals.setXYZ(i, softened.x, softened.y, softened.z);
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3));
  geometry.scale(...size);
  geometry.rotateX((random() - .5) * .48);
  geometry.rotateY((random() - .5) * .38);
  geometry.rotateZ(tilt);
  geometry.translate(...position);
  return geometry;
}
