import { raceColors } from './race-colors.js';
import { seatCount } from './race-protocol.js';
import { roster } from './race-roster.js';

const get = id => document.getElementById(id);

export function makeLobby(onStart, onLeave, track) {
  const panel = get('room-lobby');
  const status = get('lobby-status');
  const invite = get('room-invite');
  const share = get('room-share');
  const code = get('room-code');
  const linkField = get('room-link');
  const copyStatus = get('copy-status');
  const start = get('room-start');
  const slots = get('room-players');
  get('room-leave').onclick = () => onLeave();
  start.onclick = () => onStart();
  get('copy-code').onclick = async () => {
    try {
      await navigator.clipboard.writeText(linkField.value);
      linkField.hidden = true;
      copyStatus.textContent = 'Invite link copied.';
    } catch {
      linkField.hidden = false;
      linkField.focus();
      linkField.select();
      copyStatus.textContent = 'Invite link selected. Copy it to share.';
    }
    copyStatus.hidden = false;
  };
  return {
    connect() {
      panel.hidden = false;
      share.hidden = invite.hidden = start.hidden = linkField.hidden = copyStatus.hidden = true;
      slots.replaceChildren();
      status.textContent = 'Connecting…';
    },
    welcome(message) {
      code.value = message.code;
      const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
      const link = new URL((local && message.shareUrl) || location.pathname, location.href);
      if (track !== 'dirt') link.searchParams.set('track', track);
      link.searchParams.set('join', message.code);
      linkField.value = link.href;
      share.hidden = invite.hidden = false;
    },
    room({ players, seats = seatCount, host, racing, reason }, id) {
      start.hidden = host !== id || racing;
      status.textContent = racing ? 'Race underway. You can join the next race.'
        : host !== id ? 'Waiting for the host to start.'
        : 'Share the invite link with your friends.';
      if (reason === 'host-left') status.textContent = host === id
        ? 'The host left. You can start a new race when everyone is ready.'
        : 'The host left. Waiting for the new host to start.';
      slots.replaceChildren(...Array.from({ length: seats }, (_, slot) => {
        const player = players.find(member => member.slot === slot);
        const item = document.createElement('li');
        item.style.color = raceColors[slot];
        item.textContent = player
          ? player.name + (player.id === id ? ' (you)' : '') + (player.id === host ? ' · Host' : '')
          : roster[slot][1] + ' (AI)';
        return item;
      }));
    },
    show() { panel.hidden = false; },
    hide() { panel.hidden = true; }
  };
}
