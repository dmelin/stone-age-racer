import { trackId, trackLength, trackName } from './track.js';
import { trackOutline } from './track-map.js';
import { defaultLaps, formatLapCount, maxLaps, seatCount } from './race-protocol.js';

export function wireRaceSetup(form, racerName, options) {
  const tracks = form.elements.track;
  const laps = form.elements.laps;
  const opponents = form.elements.opponents;
  tracks.value = trackId;
  for (let count = 1; count < seatCount; count++) opponents.add(new Option(count, count));
  opponents.value = 2;
  for (let count = 1; count <= maxLaps; count++) laps.add(new Option(count, count));
  laps.value = defaultLaps;
  document.querySelector('#track-name').textContent = trackName;
  const trackDetails = document.querySelector('#track-details');

  document.querySelector('#track-outline').setAttribute('d', trackOutline);

  const solo = form.querySelector('[value="solo"]');
  const host = form.querySelector('[value="host"]');
  const roomControls = form.querySelector('.room-controls');
  const modeButtons = [...form.querySelectorAll('[data-mode]')];
  function setMode(mode) {
    solo.hidden = mode === 'multiplayer';
    roomControls.hidden = !solo.hidden;
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    document.querySelector('#setup-caption').textContent = (solo.hidden ? 'Multiplayer' : 'Solo race') + ' · ' + trackName;
  }
  for (const button of modeButtons) button.addEventListener('click', () => setMode(button.dataset.mode));
  setMode(options.get('mode') === 'multiplayer' || options.has('join') ? 'multiplayer' : 'solo');

  for (const picker of form.querySelectorAll('.count-picker')) {
    const select = picker.querySelector('select');
    const count = picker.querySelector('output');
    const buttons = [...picker.querySelectorAll('[data-count-step]')];
    const requested = options.get(select.name);
    if ([...select.options].some(option => option.value === requested)) select.value = requested;
    function updateCount() {
      count.value = select.value;
      buttons[0].disabled = select.selectedIndex === 0;
      buttons[1].disabled = select.selectedIndex === select.length - 1;
      if (select === laps) {
        trackDetails.textContent = Math.round(trackLength) + ' m · ' + formatLapCount(Number(laps.value));
      }
    }
    for (const button of buttons) {
      button.addEventListener('click', () => {
        select.selectedIndex += Number(button.dataset.countStep);
        updateCount();
        if (button.disabled && document.activeElement === button) {
          buttons.find(other => !other.disabled).focus();
        }
      });
    }
    updateCount();
  }

  for (const button of form.querySelectorAll('[data-track-step]')) {
    button.addEventListener('click', () => {
      tracks.selectedIndex = (tracks.selectedIndex + Number(button.dataset.trackStep) + tracks.length) % tracks.length;
      const settings = new FormData(form);
      const next = new URL(location.href);
      if (tracks.value === 'dirt') next.searchParams.delete('track');
      else next.searchParams.set('track', tracks.value);
      next.searchParams.set('vehicle', settings.get('vehicle'));
      next.searchParams.set('opponents', settings.get('opponents'));
      next.searchParams.set('laps', settings.get('laps'));
      if (solo.hidden) next.searchParams.set('mode', 'multiplayer');
      else next.searchParams.delete('mode');
      sessionStorage.setItem('stone-age-racer-name', racerName.value);
      location.assign(next);
    });
  }
  racerName.addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    form.requestSubmit(solo.hidden ? host : solo);
  });
}
