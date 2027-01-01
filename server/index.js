import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attachRooms } from './rooms.js';

const root = resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const port = Number(process.env.PORT) || 8080;
const host = process.env.HOST || (process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1');
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg'
};

const server = createServer((request, response) => {
  const pathname = request.url.split('?')[0];
  const file = join(root, pathname === '/' ? 'index.html' : pathname);
  try {
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw new Error('File not found');
  } catch {
    response.writeHead(404).end('Not found');
    return;
  }
  response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
  const stream = createReadStream(file);
  stream.on('error', () => response.destroy());
  stream.pipe(response);
});

const lan = Object.values(networkInterfaces()).flat().find(address => address.family === 'IPv4' && !address.internal);
const shareUrl = host === '0.0.0.0' && lan ? 'http://' + lan.address + ':' + port : null;
attachRooms(server, { shareUrl });
server.listen(port, host, () => console.log('Stone Age Racer at ' + (shareUrl ?? 'http://' + host + ':' + port)));
