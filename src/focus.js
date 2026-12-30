import * as T from 'three';

export function makeFocus(renderer, camera) {
  const target = new T.WebGLRenderTarget(1, 1);
  const screen = new T.Scene();
  const shader = new T.ShaderMaterial({
    uniforms: {
      image: { value: target.texture },
      pixel: { value: new T.Vector2() },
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
      uniform vec2 pixel;
      uniform float blurScale;
      varying vec2 uvScreen;
      void main() {
        vec4 color = texture2D(image, uvScreen);
        // Keep the band around the chase camera's usual framing sharp.
        float blur = smoothstep(0.13, 0.45, abs(uvScreen.y - 0.46));
        if (blur > 0.01) {
          vec2 offset = pixel * blur * blurScale;
          vec2 diagonal = offset * vec2(0.86, 0.55);
          vec2 crosswise = offset * vec2(-0.55, 0.86);
          color = 0.32 * color + 0.17 * (
            texture2D(image, uvScreen + diagonal) +
            texture2D(image, uvScreen - diagonal) +
            texture2D(image, uvScreen + crosswise) +
            texture2D(image, uvScreen - crosswise)
          );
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
      shader.uniforms.blurScale.value = 6 * renderer.getPixelRatio() * Math.min(1, window.innerHeight / 800);
    },
    draw(scene, enabled) {
      if (!enabled) {
        renderer.render(scene, camera);
        return;
      }
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(screen, camera);
    }
  };
}
