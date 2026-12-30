import * as T from 'three';

export function makeFocus(renderer, camera) {
  const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 2 });
  target.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
  const screen = new T.Scene();
  const shader = new T.ShaderMaterial({
    uniforms: {
      image: { value: target.texture },
      depth: { value: target.depthTexture },
      pixel: { value: new T.Vector2() },
      near: { value: camera.near },
      far: { value: camera.far },
      focus: { value: 16 },
      blurScale: { value: 1 }
    },
    vertexShader: `
      varying vec2 uvScreen;
      void main() {
        uvScreen = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      uniform sampler2D image;
      uniform sampler2D depth;
      uniform vec2 pixel;
      uniform float near;
      uniform float far;
      uniform float focus;
      uniform float blurScale;
      varying vec2 uvScreen;
      void main() {
        float raw = texture2D(depth, uvScreen).x;
        float distanceFromCamera = near * far / (far - raw * (far - near));
        float blur = smoothstep(1.75, 6.30, abs(distanceFromCamera - focus)) * 13.0 * blurScale;
        vec4 color = texture2D(image, uvScreen);
        if (blur > 0.65) {
          color *= 2.0;
          for (int i = 0; i < 16; ++i) {
            float ring = sqrt((float(i) + 0.65) / 16.0);
            float angle = float(i) * 2.399963;
            vec2 offset = vec2(cos(angle), sin(angle)) * ring * blur * pixel;
            color += texture2D(image, uvScreen + offset);
          }
          color /= 18.0;
        }
        gl_FragColor = color;
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    depthTest: false,
    depthWrite: false
  });
  const fullscreen = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
  // The vertex shader draws in clip space, independent of the chase camera.
  fullscreen.frustumCulled = false;
  screen.add(fullscreen);
  const size = new T.Vector2();
  return {
    resize() {
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      shader.uniforms.pixel.value.set(1 / size.x, 1 / size.y);
      shader.uniforms.blurScale.value = renderer.getPixelRatio() * Math.min(1, window.innerHeight / 800);
    },
    draw(scene, enabled, distance) {
      if (!enabled) {
        renderer.render(scene, camera);
        return;
      }
      shader.uniforms.focus.value = distance;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(screen, camera);
    }
  };
}
