import * as T from 'three';
import { roadHeightAt } from './road-bumps.js';
import { stonebackWorldSize } from './stoneback-layout.js';
import { isCrossroads, isStoneback } from './track.js';

const mapSize = isStoneback ? stonebackWorldSize : isCrossroads ? 126 : 96;
const mapCenter = new T.Vector2(isCrossroads || isStoneback ? 0 : -13, -2);
const resolution = isStoneback ? 4096 : 2048;
const maxVertices = 1024 * 6;

export function makeTireTracks(renderer) {
  const target = new T.WebGLRenderTarget(resolution, resolution, {
    depthBuffer: false, stencilBuffer: false, generateMipmaps: false
  });
  const scene = new T.Scene();
  const camera = new T.Camera();
  const position = new Float32Array(maxVertices * 3);
  const stamp = new Float32Array(maxVertices * 4);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(position, 3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('stamp', new T.BufferAttribute(stamp, 4).setUsage(T.DynamicDrawUsage));
  geometry.setDrawRange(0, 0);
  const material = new T.ShaderMaterial({
    uniforms: { mapCenter: { value: mapCenter }, mapSize: { value: mapSize } },
    vertexShader: `
      uniform vec2 mapCenter;
      uniform float mapSize;
      attribute vec4 stamp;
      varying vec4 tread;
      void main() {
        tread = stamp;
        gl_Position = vec4((position.xz - mapCenter) * (2.0 / mapSize), 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec4 tread;
      float pad(vec2 uv, vec2 center, vec2 radius) {
        return 1.0 - smoothstep(0.72, 1.0, length((uv - center) / radius));
      }
      void main() {
        if (tread.w < 0.0) {
          vec2 uv = tread.xy;
          float toes = max(pad(uv, vec2(0.0, 0.58), vec2(0.23, 0.38)),
            pad(vec2(abs(uv.x), uv.y), vec2(0.48, 0.36), vec2(0.27, 0.37)));
          float heel = pad(uv, vec2(0.0, -0.22), vec2(0.68, 0.67));
          float print = max(toes, heel);
          gl_FragColor = vec4(print * -tread.w * 0.91, print * 0.09, 0.0, 1.0);
          return;
        }
        float across = abs(tread.x);
        if (tread.z < 0.0) {
          float edge = 0.79 + 0.09 * sin(tread.y * 18.0 + tread.x * 5.0);
          float rut = 1.0 - smoothstep(0.25, edge, across);
          float ridge = smoothstep(edge - 0.28, edge - 0.04, across)
            * (1.0 - smoothstep(edge, 1.0, across));
          float roughness = 0.85 + 0.15 * sin(tread.y * 29.0 - tread.x * 12.0);
          gl_FragColor = vec4(rut * roughness * 0.66, ridge * 0.42, 0.0, 1.0);
          return;
        }
        float lane = 1.0 - smoothstep(0.03, 0.95, across);
        float shoulder = smoothstep(0.29, 0.73, across) * (1.0 - smoothstep(0.69, 1.0, across));
        float lug = 0.91 + 0.09 * cos(tread.y * 42.0 + across * 2.8);
        float skid = tread.z;
        float contact = tread.w;
        gl_FragColor = vec4(
          lane * mix(lug, 1.0, skid) * contact * 0.28,
          shoulder * contact * (0.16 + skid * 0.15),
          lane * skid * contact * 0.45,
          1.0
        );
      }
    `,
    side: T.DoubleSide,
    transparent: true,
    blending: T.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    toneMapped: false
  });
  const strokes = new T.Mesh(geometry, material);
  strokes.frustumCulled = false;
  scene.add(strokes);

  let vertexCount = 0;
  let wheelHistory = new WeakMap();
  let boulderHistory = new WeakMap();
  const wheelCenter = new T.Vector3();
  const previousClearColor = new T.Color();

  function vertex(x, z, across, phase, skid, contact) {
    const p = vertexCount * 3, s = vertexCount * 4;
    position[p] = x;
    position[p + 2] = z;
    stamp[s] = across;
    stamp[s + 1] = phase;
    stamp[s + 2] = skid;
    stamp[s + 3] = contact;
    vertexCount++;
  }

  function addStroke(history, endX, endZ, width, distance, skid, contact) {
    if (vertexCount + 6 > maxVertices) return;
    const edgeX = (endZ - history.z) * width / (2 * distance);
    const edgeZ = (history.x - endX) * width / (2 * distance);
    const start = history.phase;
    const end = start + distance;
    vertex(history.x - edgeX, history.z - edgeZ, -1, start, skid, contact);
    vertex(history.x + edgeX, history.z + edgeZ, 1, start, skid, contact);
    vertex(endX + edgeX, endZ + edgeZ, 1, end, skid, contact);
    vertex(history.x - edgeX, history.z - edgeZ, -1, start, skid, contact);
    vertex(endX + edgeX, endZ + edgeZ, 1, end, skid, contact);
    vertex(endX - edgeX, endZ - edgeZ, -1, end, skid, contact);
  }

  return {
    apply(surface, sand) {
      surface.onBeforeCompile = shader => {
        shader.uniforms.tireMap = { value: target.texture };
        shader.uniforms.tireCenter = { value: mapCenter };
        shader.uniforms.tireMapSize = { value: mapSize };
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec2 tireWorld;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\ntireWorld = (modelMatrix * vec4(transformed, 1.0)).xz;');
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>
            varying vec2 tireWorld;
            uniform sampler2D tireMap;
            uniform vec2 tireCenter;
            uniform float tireMapSize;
          `)
          .replace('#include <map_fragment>', `#include <map_fragment>
            vec2 tireUV = (tireWorld - tireCenter) / tireMapSize + 0.5;
            vec3 tireMark = texture2D(tireMap, tireUV).rgb;
            float tireRut = 1.0 - exp(-tireMark.r * 1.65);
            float tireSkid = 1.0 - exp(-tireMark.b * 1.42);
            diffuseColor.rgb *= 1.0 - tireRut * ${sand ? '0.24' : '0.34'} - tireSkid * ${sand ? '0.13' : '0.22'};
            diffuseColor.rgb += vec3(0.31, 0.22, 0.12) * tireMark.g * ${sand ? '0.35' : '0.11'};
          `);
      };
      surface.customProgramCacheKey = () => sand ? 'sand-tire-tracks' : 'dirt-tire-tracks';
    },

    record(driver) {
      for (const wheel of driver.wheels) {
        wheel.steer.getWorldPosition(wheelCenter);
        const clearance = wheelCenter.y - wheel.radius * driver.scale - roadHeightAt(wheelCenter.x, wheelCenter.z);
        if (driver.airborne || clearance > .10) {
          wheelHistory.delete(wheel);
          continue;
        }
        let history = wheelHistory.get(wheel);
        if (!history) {
          history = { x: wheelCenter.x, z: wheelCenter.z, phase: 0 };
          wheelHistory.set(wheel, history);
          continue;
        }
        const dx = wheelCenter.x - history.x, dz = wheelCenter.z - history.z;
        const distance = Math.hypot(dx, dz);
        if (distance < .065) continue;
        const heading = driver.root.rotation.y + wheel.steer.rotation.y;
        const lateral = Math.abs(dx * Math.cos(heading) - dz * Math.sin(heading)) / distance;
        const skid = T.MathUtils.smoothstep(lateral, .18, .72);
        const width = wheel.width * driver.scale * (1.66 + skid * .62);
        const contact = 1 - T.MathUtils.smoothstep(clearance, .015, .10) * .75;
        // A reset or teleport must never paint a line across the field.
        if (distance < 1.4) addStroke(history, wheelCenter.x, wheelCenter.z, width, distance, skid, contact);
        history.x = wheelCenter.x;
        history.z = wheelCenter.z;
        history.phase = (history.phase + distance) % 8;
      }
    },

    recordBoulder(rock, x, z) {
      let history = boulderHistory.get(rock);
      if (!history) {
        history = { x: rock.x, z: rock.z, phase: 0 };
        boulderHistory.set(rock, history);
      }
      const distance = Math.hypot(x - history.x, z - history.z);
      if (distance < .075) return;
      addStroke(history, x, z, rock.radius * 1.7, distance, -1, 1);
      history.x = x;
      history.z = z;
      history.phase += distance;
    },

    recordFootprint(position, yaw, front) {
      if (vertexCount + 6 > maxVertices) return false;
      const width = front ? .52 : .60;
      const length = front ? .70 : .77;
      const sin = Math.sin(yaw), cos = Math.cos(yaw);
      // The planted point is the ankle. Center the print under the foot and toes.
      const x = position.x - sin * .10, z = position.z - cos * .10;
      const corner = (across, forward) => vertex(
        x + across * cos * width / 2 - forward * sin * length / 2,
        z - across * sin * width / 2 - forward * cos * length / 2,
        across, forward, 0, -.95
      );
      corner(-1, -1);
      corner(1, -1);
      corner(1, 1);
      corner(-1, -1);
      corner(1, 1);
      corner(-1, 1);
      return true;
    },

    flush() {
      if (!vertexCount) return;
      geometry.setDrawRange(0, vertexCount);
      for (const attribute of Object.values(geometry.attributes)) {
        attribute.clearUpdateRanges();
        attribute.addUpdateRange(0, vertexCount * attribute.itemSize);
        attribute.needsUpdate = true;
      }
      const previous = renderer.getRenderTarget();
      const autoClear = renderer.autoClear;
      renderer.autoClear = false;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(previous);
      renderer.autoClear = autoClear;
      vertexCount = 0;
    },

    reset() {
      wheelHistory = new WeakMap();
      boulderHistory = new WeakMap();
      vertexCount = 0;
      const previous = renderer.getRenderTarget();
      renderer.getClearColor(previousClearColor);
      const alpha = renderer.getClearAlpha();
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      renderer.clear(true, false, false);
      renderer.setClearColor(previousClearColor, alpha);
      renderer.setRenderTarget(previous);
    }
  };
}
