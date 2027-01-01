import { MathUtils } from 'three';
import musicUrl from './audio/flint-run.mp3?url';

const assets = import.meta.glob('./audio/*.wav', { eager: true, import: 'default', query: '?url' });
const clamp = (value, min = 0, max = 1) => MathUtils.clamp(value, min, max);
const cartPitch = { standard: 1, speedster: 1.24, heavy: .76 };
export const collisionSounds = ['rock-hit', 'dino-hit', 'car-hit'];

export function makeRaceAudio() {
  const AudioContext = window.AudioContext ?? window.webkitAudioContext;
  const buffers = new Map(), carts = new Map(), shots = new Set();
  const pending = [];
  let context, output, master, wings, music, muted = false;

  function load(name, url) {
    fetch(url).then(response => {
      if (!response.ok) throw new Error(response.statusText);
      return response.arrayBuffer();
    }).then(data => context.decodeAudioData(data))
      .then(buffer => buffers.set(name, buffer))
      .catch(error => console.warn('Could not load race sound', name, error));
  }

  function unlock() {
    if (!AudioContext) return;
    if (!context) {
      try {
        context = new AudioContext();
      } catch {
        return;
      }
      output = context.createDynamicsCompressor();
      output.threshold.value = -18;
      output.ratio.value = 4;
      master = context.createGain();
      output.connect(master).connect(context.destination);
      for (const [path, url] of Object.entries(assets)) {
        const name = path.slice('./audio/'.length, -'.wav'.length);
        load(name, url);
      }
      load('music', musicUrl);
    }
    const removeUnlockListeners = () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    if (context.state === 'running') removeUnlockListeners();
    else context.resume().then(removeUnlockListeners).catch(() => {});
  }
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  function voice(name, loop, pitch, volume = 0, pan = 0) {
    const buffer = buffers.get(name);
    if (!buffer) return null;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const stereo = context.createStereoPanner();
    source.buffer = buffer;
    source.loop = loop;
    source.playbackRate.value = pitch;
    gain.gain.value = volume;
    stereo.pan.value = pan;
    source.connect(gain).connect(stereo).connect(output);
    const playing = { source, gain: gain.gain, pan: stereo.pan };
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      stereo.disconnect();
      shots.delete(playing);
    };
    source.start(0, loop && name === 'rolling' ? Math.random() * buffer.duration : 0);
    return playing;
  }

  function reset() {
    stopMusic();
    pending.length = 0;
    for (const shot of shots) shot.source.stop();
    shots.clear();
    for (const { roll, drift } of carts.values()) {
      roll?.source.stop();
      drift?.source.stop();
    }
    carts.clear();
    wings?.source.stop();
    wings = null;
  }

  function stopMusic() {
    if (!music) return;
    const now = context.currentTime;
    music.gain.setTargetAtTime(0, now, .08);
    music.source.stop(now + .40);
    music = null;
  }

  function play(name, position, gain, pitch = 1) {
    if (context?.state !== 'running') return;
    const { x, y = 0, z } = position;
    pending.push({ name, position: { x, y, z }, gain, pitch });
  }

  function update(drivers, bird, listener, cameraYaw, playerDrifting, player, speedFactor, paused, racing) {
    if (context?.state !== 'running') return;
    const now = context.currentTime;
    if (muted !== paused) {
      muted = paused;
      master.gain.setTargetAtTime(paused ? 0 : 1, now, .025);
    }
    if (!racing) stopMusic();
    else if (!music && !paused) {
      music = voice('music', true, 1);
      music?.gain.setTargetAtTime(.32, now, .12);
    }
    const rightX = Math.cos(cameraYaw), rightZ = -Math.sin(cameraYaw);
    function spatial(position, range) {
      const x = position.x - listener.x, z = position.z - listener.z;
      const distance = Math.hypot(x, (position.y ?? 0) - listener.y, z);
      return {
        gain: (1 - clamp(distance / range)) ** 2,
        pan: clamp((x * rightX + z * rightZ) / Math.max(5, distance), -.85, .85)
      };
    }
    function mix(playing, placement, level, pitch) {
      if (!playing) return;
      playing.gain.setTargetAtTime(level * placement.gain, now, .045);
      playing.pan.setTargetAtTime(placement.pan, now, .045);
      playing.source.playbackRate.setTargetAtTime(pitch, now, .08);
    }

    for (const cue of pending) {
      if (paused) break;
      const placement = spatial(cue.position, cue.name === 'squawk' ? 100 : 42);
      const attenuation = cue.name === 'squawk' ? Math.max(.58, placement.gain) : placement.gain;
      if (attenuation < .004) continue;
      const shot = voice(cue.name, false, cue.pitch, cue.gain * attenuation, placement.pan);
      if (shot) shots.add(shot);
    }
    pending.length = 0;

    for (const driver of drivers) {
      const position = driver.root.position;
      const placement = spatial(position, 38);
      const moving = !paused && !driver.airborne;
      const { x, z } = driver.velocity;
      const speed = moving ? Math.hypot(x, z) * (driver === player ? speedFactor : 1) : 0;
      const pace = clamp(speed / driver.topSpeed, 0, 1.4);
      const yaw = driver.root.rotation.y;
      const slip = Math.abs(x * Math.cos(yaw) - z * Math.sin(yaw));
      const slide = driver === player
        ? (playerDrifting ? Math.max(.24, slip / 4) : 0)
        : Math.max(Math.abs(driver.drift ?? 0), (slip - .9) / 4);
      const pitch = (cartPitch[driver.model] ?? 1) * (.58 + pace * .55 + (Number(driver.number) % 7) * .012);
      const rolling = .40 * clamp((speed - .25) / 9) ** .8;
      const drifting = .30 * clamp(slide) * clamp((speed - 2) / 7);
      if (!carts.has(driver) && speed > .25 && placement.gain > .004) carts.set(driver, {});
      const cart = carts.get(driver);
      if (!cart) continue;
      if (rolling > 0) cart.roll ??= voice('rolling', true, pitch);
      if (drifting > 0) cart.drift ??= voice('drift', true, .8 + pace * .3);
      mix(cart.roll, placement, rolling, pitch);
      mix(cart.drift, placement, drifting, .8 + pace * .3);
    }

    if (bird?.root.visible) {
      const placement = spatial(bird.root.position, 35);
      const level = paused ? 0 : .28 * bird.flightSpread;
      if (level > 0) wings ??= voice('flight', true, 1);
      mix(wings, placement, level, 1);
    }
  }

  return { play, reset, update };
}
