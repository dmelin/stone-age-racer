import * as T from 'three';
import { randomFrom } from './buggy.js';

const size = 192;
const cells = 14;
const random = randomFrom(381);
const seeds = Array.from({ length: cells * cells }, () => ({
  x: .20 + random() * .60, y: .20 + random() * .60, tint: random()
}));
const texels = new Uint8Array(size * size * 4);
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const u = x * cells / size;
    const v = y * cells / size;
    const i = Math.floor(u), j = Math.floor(v);
    let first = Infinity, second = Infinity, tint = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const col = i + dx, row = j + dy;
        const seed = seeds[((row + cells) % cells) * cells + (col + cells) % cells];
        const d = (u - col - seed.x) ** 2 + (v - row - seed.y) ** 2;
        if (d < first) {
          second = first;
          first = d;
          tint = seed.tint;
        } else if (d < second) second = d;
      }
    }
    const relief = T.MathUtils.smoothstep(Math.sqrt(second) - Math.sqrt(first), .025, .24);
    const grain = random();
    texels.set([Math.round(255 * (.86 * relief + .14 * grain)),
      Math.round(255 * (.67 * tint + .22 * relief + .11 * grain)), Math.round(grain * 255), 255], (y * size + x) * 4);
  }
}
const texture = new T.DataTexture(texels, size, size);
texture.wrapS = texture.wrapT = T.RepeatWrapping;
texture.magFilter = T.LinearFilter;
texture.minFilter = T.LinearMipmapLinearFilter;
texture.generateMipmaps = true;
texture.needsUpdate = true;

export function dinosaurSkin(options) {
  const material = new T.MeshStandardMaterial(options);
  material.onBeforeCompile = shader => {
    shader.uniforms.hideScales = { value: texture };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 hideRest; varying vec3 vHideRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHideRest = hideRest;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHideRest; uniform sampler2D hideScales;')
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec3 bindNormal = normalize(cross(dFdx(vHideRest), dFdy(vHideRest)));
        vec3 axes = pow(abs(bindNormal), vec3(5.0));
        axes /= max(dot(axes, vec3(1.0)), .001);
        vec3 p = vHideRest * 1.18;
        vec3 scales = texture2D(hideScales, p.yz).rgb * axes.x
          + texture2D(hideScales, p.xz + vec2(.37, .13)).rgb * axes.y
          + texture2D(hideScales, p.xy + vec2(.11, .71)).rgb * axes.z;
        float hideMottle = sin(p.x * 17.0 + p.z * 11.0) * sin(p.y * 13.0 - p.z * 7.0);
        diffuseColor.rgb *= .90 + scales.g * .19 + hideMottle * .065;
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (.5 - scales.r) * .17, .0, 1.0);
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec3 viewX = dFdx(-vViewPosition);
        vec3 viewY = dFdy(-vViewPosition);
        vec3 crossX = cross(viewY, normal);
        vec3 crossY = cross(normal, viewX);
        float det = dot(viewX, crossX);
        vec3 grainGradient = sign(det) * (dFdx(scales.r) * crossX + dFdy(scales.r) * crossY);
        normal = normalize(max(abs(det), 1e-10) * normal - .0019 * grainGradient);
      `);
  };
  return material;
}
