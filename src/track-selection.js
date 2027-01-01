const names = { dirt: 'Dirt Loop', eight: 'The Eight', crossroads: 'Crossroads', stoneback: 'Stoneback Run' };
const requestedTrack = new URLSearchParams(globalThis.location?.search ?? '').get('track');
export const trackId = Object.hasOwn(names, requestedTrack) ? requestedTrack : 'dirt';
export const trackName = names[trackId];
