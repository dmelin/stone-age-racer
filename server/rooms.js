import { randomBytes } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { normalizeRoomCode } from '../src/room-code.js';
import { shuffledGridSlots } from '../src/race-grid.js';
import { countdownSeconds, defaultLaps, maxLaps, seatCount, validCar, validDinosaurSlot, validDinosaurState, validFootprints, validLapCount } from '../src/race-protocol.js';
import { vehicleTypes } from '../src/vehicle-types.js';

const tracks = ['dirt', 'eight', 'crossroads', 'stoneback'];

export function attachRooms(server, { shareUrl = null } = {}) {
  const rooms = new Map();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  let nextId = 1;
  const send = (ws, message) => {
    if (ws.readyState === ws.OPEN && ws.bufferedAmount < 64 * 1024) ws.send(JSON.stringify(message));
  };
  const broadcast = (room, message, except) => {
    for (const player of room.players) if (player !== except) send(player.ws, message);
  };
  const roster = room => room.players.map(({ id, slot, name, model }) => ({ id, slot, name, model }));
  const announce = (room, reason) => broadcast(room, {
    type: 'room', players: roster(room), seats: room.seats, host: room.players[0].id, racing: room.racing, reason
  });
  const fail = (ws, message) => send(ws, { type: 'error', message });

  function enter(ws, { type, room: rawCode, track, name, model, opponents = seatCount - 1, laps = defaultLaps }) {
    if (!tracks.includes(track) || !Object.hasOwn(vehicleTypes, model)) return fail(ws, 'Choose a track and vehicle.');
    let room;
    if (type === 'host') {
      if (!Number.isInteger(opponents) || opponents < 1 || opponents >= seatCount) {
        return fail(ws, 'Choose between 1 and ' + (seatCount - 1) + ' opponents.');
      }
      if (!validLapCount(laps)) return fail(ws, 'Choose between 1 and ' + maxLaps + ' laps.');
      if (rooms.size >= 200) return fail(ws, 'The server is full.');
      let code;
      do { code = normalizeRoomCode(randomBytes(8).toString('hex')); } while (rooms.has(code));
      room = { code, track, seats: opponents + 1, laps, players: [], racing: false, round: 0 };
      rooms.set(code, room);
    } else {
      room = rooms.get(normalizeRoomCode(rawCode));
      if (!room) return fail(ws, 'Room code not found.');
      if (room.players.length >= room.seats) return fail(ws, 'That room is full (' + room.seats + ' seats).');
      if (track !== room.track) return send(ws, { type: 'track', track: room.track, code: room.code });
    }
    let slot = 0;
    while (room.players.some(player => player.slot === slot)) slot++;
    const player = {
      id: nextId++, ws, slot, model, round: 0,
      name: (typeof name === 'string' ? name : '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16) || 'Racer'
    };
    room.players.push(player);
    send(ws, { type: 'welcome', code: room.code, id: player.id, shareUrl, now: Date.now() });
    announce(room);
    return { room, player };
  }

  function checkFinish(room) {
    if (!room.racing || room.finishedSlots.size < room.seats) return false;
    room.racing = false;
    return true;
  }

  function leave({ room, player }) {
    const wasHost = room.players[0] === player;
    room.players = room.players.filter(other => other !== player);
    if (!room.players.length) return rooms.delete(room.code);
    const aborted = wasHost && room.racing;
    if (aborted) {
      room.racing = false;
      room.round++;
      broadcast(room, { type: 'aborted' });
    } else if (player.round === room.round) {
      broadcast(room, { type: 'vacated', round: room.round, slot: player.slot });
    }
    checkFinish(room);
    announce(room, aborted ? 'host-left' : undefined);
  }

  function start(room) {
    room.racing = true;
    room.round++;
    room.finishedSlots = new Set();
    for (const player of room.players) player.round = room.round;
    broadcast(room, {
      type: 'start', round: room.round, at: Date.now() + countdownSeconds * 1000 + 240,
      players: roster(room), seats: room.seats, laps: room.laps, gridSlots: shuffledGridSlots(room.seats),
      dinosaurSeed: randomBytes(4).readUInt32LE()
    });
    announce(room);
  }

  function relay(room, player, message) {
    if (!room.round || player.round !== room.round || message.round !== room.round || !validCar(message.car)) return;
    const { pose, progress, finish, impacts, lapTiming, stats } = message.car;
    const update = { type: 'state', round: room.round, slot: player.slot, car: { pose, progress, finish, impacts, lapTiming, stats } };
    if (Array.isArray(message.dinosaurHits) && message.dinosaurHits.every(validDinosaurSlot)) {
      update.dinosaurHits = [...new Set(message.dinosaurHits)];
    }
    if (room.players[0] === player) {
      if (!validDinosaurState(message.dinosaurs) || !Array.isArray(message.bots) || message.bots.length !== room.seats) return;
      const occupied = new Set(room.players.filter(p => p.round === room.round).map(p => p.slot));
      update.bots = message.bots.map((car, slot) => {
        if (occupied.has(slot) || !validCar(car)) return null;
        const { pose, progress, finish, impacts, lapTiming, stats } = car;
        return { pose, progress, finish, impacts, lapTiming, stats };
      });
      update.dinosaurs = message.dinosaurs;
    }
    broadcast(room, update, player);
    if (finish !== null) room.finishedSlots.add(player.slot);
    update.bots?.forEach((bot, slot) => {
      if (bot && bot.finish !== null) room.finishedSlots.add(slot);
    });
    if (checkFinish(room)) announce(room);
  }

  function relayFootprints(room, player, { round, prints }) {
    if (!room.round || round !== room.round || player.round !== round || room.players[0] !== player
      || !validFootprints(prints)) return;
    const update = JSON.stringify({ type: 'footprints', round, prints });
    for (const guest of room.players) {
      if (guest === player || guest.round !== round || guest.ws.readyState !== guest.ws.OPEN) continue;
      // Landings are persistent marks. Keep them in the reliable stream even if a pose is skipped.
      if (guest.ws.bufferedAmount > 512 * 1024) guest.ws.terminate();
      else guest.ws.send(update);
    }
  }

  function upgrade(request, socket, head) {
    if (request.url.split('?')[0] !== '/race') return;
    if (sockets.clients.size >= 300) return socket.destroy();
    sockets.handleUpgrade(request, socket, head, ws => sockets.emit('connection', ws));
  }

  server.on('upgrade', upgrade);
  sockets.on('connection', ws => {
    let seat;
    ws.on('pong', () => { ws.silent = false; });
    ws.on('error', () => ws.close());
    ws.on('close', () => { if (seat) leave(seat); });
    ws.on('message', data => {
      let message;
      try { message = JSON.parse(data); } catch { return; }
      if (!seat) {
        if (message?.type === 'host' || message?.type === 'join') seat = enter(ws, message);
        return;
      }
      const { room, player } = seat;
      if (message?.type === 'start' && room.players[0] === player && !room.racing) start(room);
      if (message?.type === 'state') relay(room, player, message);
      if (message?.type === 'footprints') relayFootprints(room, player, message);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (ws.silent) ws.terminate();
      else {
        ws.silent = true;
        ws.ping();
      }
    }
  }, 30_000);
  heartbeat.unref();
  server.once('close', () => {
    clearInterval(heartbeat);
    server.off('upgrade', upgrade);
    sockets.close();
  });
}
