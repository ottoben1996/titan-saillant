import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { getProgram } from '../domain/programs';
import { db } from '../storage/db';
import { gallery } from '../storage/localPhotos';
import { deleteProfileData, saveSession } from '../storage/sessionRepository';
import { createRunner } from '../workout/runner';
import { announce, change, preference, saveAutomatically } from './phone';

function bridge() {
  const phone = {
    awake: vi.fn(),
    say: vi.fn(),
    notifications: vi.fn(),
    folder: vi.fn(),
    forget: vi.fn(),
    rest: vi.fn(),
    hasFolder: vi.fn(() => false),
    backup: vi.fn(),
    send: vi.fn(),
  };
  window.Coach6 = phone;
  return phone;
}
afterEach(async () => {
  delete window.Coach6;
  localStorage.clear();
  await Promise.all([...db.tables.map((t) => t.clear()), gallery.clear()]);
});
it('n’écrit le JSON du bon profil qu’après le bilan et sans les photos', async () => {
  const phone = bridge();
  const s = createRunner(getProgram('laura').days[0], 'laura');
  await saveAutomatically(s);
  expect(phone.hasFolder).not.toHaveBeenCalled();
  s.completedAt = s.startedAt;
  await saveSession(s);
  await saveSession(createRunner(getProgram('ottman').days[0], 'ottman'));
  await gallery.put({ id: 'laura:Avant', data: 'IMAGE_PRIVEE', date: s.startedAt });
  await db.preferences.put({ profileId: 'laura', key: 'machine:velo', value: { seat: '4' } });
  await saveAutomatically(s);
  expect(phone.backup).not.toHaveBeenCalled();
  phone.hasFolder.mockReturnValue(true);
  await saveAutomatically(s);
  expect(phone.backup).toHaveBeenCalledTimes(1);
  const [profile, json] = phone.backup.mock.calls[0];
  expect(profile).toBe('laura');
  expect(json).not.toContain('IMAGE_PRIVEE');
  expect(JSON.parse(json)).toMatchObject({
    sessions: [{ id: s.id }],
    preferences: [{ key: 'machine:velo', value: { seat: '4' } }],
  });
});
it('efface aussi les photos, le titre et les options du profil concerné uniquement', async () => {
  const phone = bridge();
  for (const profile of ['ottman', 'laura'] as const) {
    change(profile, 'voice', true);
    localStorage.setItem(`coach6-title:${profile}`, 'Premier pas');
    await gallery.put({ id: `${profile}:machine:velo`, data: 'IMAGE', date: '2026' });
  }
  await deleteProfileData('laura');
  expect(await gallery.toCollection().primaryKeys()).toEqual(['ottman:machine:velo']);
  expect(preference('laura', 'voice')).toBe(false);
  expect(preference('ottman', 'voice')).toBe(true);
  expect(localStorage.getItem('coach6-title:laura')).toBeNull();
  expect(localStorage.getItem('coach6-title:ottman')).toBe('Premier pas');
  expect(phone.forget).toHaveBeenCalledWith('laura');
  expect(phone.forget).toHaveBeenCalledTimes(1);
});
it('laisse le son et les notifications désactivés à la première ouverture', () => {
  const phone = bridge();
  expect(preference('ottman', 'voice')).toBe(false);
  expect(preference('ottman', 'rest')).toBe(false);
  expect(preference('ottman', 'keep')).toBe(true);
  announce('Tirage horizontal');
  expect(phone.say).toHaveBeenCalledWith('Tirage horizontal');
});
