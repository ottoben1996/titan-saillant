import type { ProfileId } from '../domain/types';
export type ProgramEdition = 1 | 3;
const key = (profile: ProfileId) => `coach-program-edition:${profile}`;
export function lireProgrammeEdition(profile: ProfileId): ProgramEdition {
  return typeof window !== 'undefined' && window.localStorage.getItem(key(profile)) === '3' ? 3 : 1;
}
export function enregistrerProgrammeEdition(profile: ProfileId, edition: ProgramEdition) {
  window.localStorage.setItem(key(profile), String(edition));
}
