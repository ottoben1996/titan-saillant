import Dexie from 'dexie';

const photos = new Dexie('coach-images-locales');
photos.version(1).stores({ images: 'id' });
export const gallery = photos.table<{ id: string; data: string; date: string }, string>('images');
