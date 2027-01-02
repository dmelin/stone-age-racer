import * as T from 'three';
import { ImprovedNoise } from 'three/addons/math/ImprovedNoise.js';
import { roadHeightAt } from './road-bumps.js';

const cloudLobes = [
  // Centers and radii in the cloud's local coordinates.
  [-.43, -.10, -.25, .48, .68, .59],
  [ .24, -.03, -.35, .63, .76, .53],
  [-.40,  .02,  .39, .50, .72, .46],
  [ .36, -.05,  .39, .53, .70, .52],
  [-.03,  .15,  .04, .63, .74, .71],
  [-.66, -.28,  .11, .33, .53, .46],
  [ .63, -.20,  .03, .34, .57, .41]
];

function makeCloudDensity() {
  const size = 48;
  const height = 24;
  const voxels = new Uint8Array(size * height * size);
  const noise = new ImprovedNoise();
  let index = 0;
  for (let z = 0; z < size; z++) {
    const pz = 2 * z / (size - 1) - 1;
    for (let y = 0; y < height; y++) {
      const py = 2 * y / (height - 1) - 1;
      for (let x = 0; x < size; x++) {
        const px = 2 * x / (size - 1) - 1;
        let shape = -1;
        for (const [cx, cy, cz, rx, ry, rz] of cloudLobes) {
          const distance = Math.hypot((px - cx) / rx, (py - cy) / ry, (pz - cz) / rz);
          shape = Math.max(shape, 1 - distance);
        }
        const billows = .36 * noise.noise(px * 4 + 8.3, py * 3 + 2.7, pz * 4 + 5.2)
          + .15 * noise.noise(px * 9 + 1.4, py * 7 + 7.9, pz * 9 + 3.5);
        // Give the outer wisps room to move before they reach the volume boundary.
        const edge = 1 - Math.max(Math.abs(px), Math.abs(py), Math.abs(pz));
        const density = T.MathUtils.smoothstep(shape + billows, -.21, .53)
          * T.MathUtils.smoothstep(edge, .01, .23);
        voxels[index++] = Math.round(density * 255);
      }
    }
  }
  const texture = new T.Data3DTexture(voxels, size, height, size);
  texture.format = T.RedFormat;
  texture.minFilter = texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function makeCloudMaterial() {
  return new T.ShaderMaterial({
    uniforms: {
      densityMap: { value: makeCloudDensity() },
      sunlight: { value: new T.Color(0xfffaf3).multiplyScalar(1.55) },
      shade: { value: new T.Color(0x859ead) },
      flowTime: { value: 0 },
      opacity: { value: 1 }
    },
    vertexShader: `
      varying vec3 entry;
      varying vec3 eye;
      void main() {
        entry = position;
        eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform highp sampler3D densityMap;
      uniform vec3 sunlight;
      uniform vec3 shade;
      uniform float flowTime;
      uniform float opacity;
      varying vec3 entry;
      varying vec3 eye;

      vec3 flow(vec3 point) {
        // Move each part of the cloud at a different phase to roll the billows.
        return point
          + sin(point.zxy * vec3(7.0, 6.0, 8.0) + flowTime * vec3(3.2, -2.6, 3.7))
            * vec3(0.041, 0.054, 0.039)
          + cos(point.yzx * 11.0 - flowTime * 2.8) * 0.016;
      }

      void main() {
        vec3 ray = normalize(entry - eye);
        vec3 exitFace = mix(vec3(-1.0), vec3(1.0), step(vec3(0.0), ray));
        vec3 exits = abs(exitFace - entry) / max(abs(ray), vec3(0.0001));
        float distance = min(exits.x, min(exits.y, exits.z));
        const int steps = 20;
        float stride = distance / float(steps);
        vec3 point = (entry + ray * stride * 0.5) * 0.5 + 0.5;
        vec3 advance = ray * stride * 0.5;
        vec4 cloud = vec4(0.0);

        for (int i = 0; i < steps; i++) {
          vec3 billow = flow(point);
          vec3 boundary = min(point, 1.0 - point);
          float edge = smoothstep(0.0, 0.075, min(boundary.x, min(boundary.y, boundary.z)));
          float density = texture(densityMap, billow).r * edge;
          if (density > 0.01) {
            float overhead = texture(densityMap, billow + vec3(-0.09, 0.22, -0.07)).r;
            float light = clamp(0.56 + 0.48 * point.y - 0.96 * overhead, 0.0, 1.0);
            float alpha = (1.0 - exp(-density * stride * 3.6)) * (1.0 - cloud.a);
            cloud.rgb += mix(shade, sunlight, light) * alpha;
            cloud.a += alpha;
          }
          if (cloud.a > 0.99) break;
          point += advance;
        }

        if (cloud.a < 0.01) discard;
        gl_FragColor = vec4(cloud.rgb / cloud.a, cloud.a * opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false
  });
}

export function makeAirborneClouds(scene, drivers) {
  const geometry = new T.BoxGeometry(2, 2, 2);
  const material = makeCloudMaterial();

  function makeCloud(driver) {
    const mesh = new T.Mesh(geometry, material);
    mesh.visible = false;
    scene.add(mesh);
    const halfWidth = Math.max(...driver.wheels.map(wheel =>
      Math.abs(wheel.steer.position.x) + wheel.width / 2)) * driver.scale;
    const halfLength = Math.max(...driver.wheels.map(wheel =>
      Math.abs(wheel.steer.position.z) + wheel.radius)) * driver.scale;
    const cloud = { driver, mesh, halfWidth, halfLength, age: 0, fullness: 0, opacity: 0 };
    mesh.onBeforeRender = () => {
      material.uniforms.flowTime.value = cloud.age;
      material.uniforms.opacity.value = cloud.opacity;
      material.uniformsNeedUpdate = true;
    };
    return cloud;
  }

  const clouds = drivers.map(makeCloud);
  function update(dt) {
    for (const cloud of clouds) {
      const { driver, mesh, halfWidth, halfLength } = cloud;
      const { root, airborne } = driver;
      const { fullness } = cloud;
      cloud.fullness = airborne ? Math.min(1, fullness + dt / .21) : Math.max(0, fullness - dt / .14);
      mesh.visible = root.visible && (airborne || cloud.fullness > 0);
      if (!mesh.visible) {
        cloud.age = 0;
        cloud.fullness = 0;
        continue;
      }

      cloud.age += dt;
      const spread = T.MathUtils.smoothstep(cloud.fullness, 0, 1);
      cloud.opacity = airborne ? .62 + .38 * spread : .62 * cloud.fullness + .38 * spread;
      const swell = .69 + .31 * spread;
      const wobble = Math.sin(cloud.age * 8) * .045 * spread;
      const { x, y, z } = root.position;
      const thickness = T.MathUtils.clamp(y - roadHeightAt(x, z) + .24, .24, .84) * (swell + wobble);
      const drift = .012 * spread;
      mesh.position.set(x - driver.velocity.x * drift, y + .18 - thickness / 2, z - driver.velocity.z * drift);
      mesh.rotation.y = root.rotation.y;
      mesh.scale.set((halfWidth + .84) * (swell + wobble), thickness / 2, (halfLength + .60) * (swell - wobble));
    }
  }

  update.add = driver => clouds.push(makeCloud(driver));
  return update;
}
