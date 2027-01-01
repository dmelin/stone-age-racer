import { attachRooms } from './server/rooms.js';

export default {
  plugins: [{
    name: 'race-rooms',
    configureServer({ httpServer }) {
      if (httpServer) attachRooms(httpServer);
    },
    configurePreviewServer({ httpServer }) {
      attachRooms(httpServer);
    }
  }]
};
