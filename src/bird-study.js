import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeCheckpointBirdModel } from './checkpoint-bird-model.js';

export function startBirdStudy(renderer, viewport) {
  const scene = new T.Scene();
  scene.background = new T.Color(0xc9beac);
  scene.fog = new T.Fog(0xc9beac, 8, 24);
  const bird = new T.Group();
  scene.add(bird);
  const { wings } = makeCheckpointBirdModel(bird);
  for (const { wing, side } of wings) wing.rotation.z = side * Math.PI / 2;

  const ground = new T.Mesh(new T.PlaneGeometry(60, 60), new T.MeshStandardMaterial({ color: 0xc9beac, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.012;
  ground.receiveShadow = true;
  scene.add(ground);
  scene.add(new T.HemisphereLight(0xfff3e3, 0x918479, 2.2));
  const key = new T.DirectionalLight(0xffeddb, 2.5);
  key.position.set(-3.2, 5, -4.1);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: .1, far: 13 });
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = .018;
  scene.add(key);

  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  viewport.appendChild(renderer.domElement);
  const camera = new T.PerspectiveCamera(32, 1, .05, 32);
  const target = new T.Vector3(0, .74, .03);
  const direction = new T.Vector3(-.60, .24, -.77).normalize();
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enablePan = false;
  controls.minPolarAngle = .23;
  controls.maxPolarAngle = Math.PI * .51;
  controls.minDistance = .9;
  controls.maxDistance = 9;
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener('change', draw);
  const resize = () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    const distance = Math.max(3, 2.25 / Math.max(.60, camera.aspect));
    camera.position.copy(target).addScaledVector(direction, distance);
    renderer.setSize(window.innerWidth, window.innerHeight);
    controls.update();
    draw();
  };
  window.addEventListener('resize', resize);
  resize();
}
