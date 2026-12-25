import type { ProfileId, WorkoutSession } from '../domain/types';
import { exportProfileData } from '../storage/backup';

export type View = 'carriere' | 'atlas' | 'express' | 'photos' | 'options' | 'machine' | 'demo' | 'film';
export function openView(view: View, exerciseId?: string) {
  window.dispatchEvent(new CustomEvent('coach-studio', { detail: { view, exerciseId } }));
}
declare global {
  interface Window {
    Coach6?: {
      awake: (active: boolean) => void;
      say: (text: string) => void;
      rest: (seconds: number) => void;
      notifications: () => void;
      folder: (profile: string) => void;
      hasFolder: (profile: string) => boolean;
      forget: (profile: string) => void;
      backup: (profile: string, data: string) => void;
      send: (name: string, mime: string, base64: string, share: boolean) => void;
    };
  }
}
export type Option = 'voice' | 'motion' | 'keep' | 'rest' | 'loud';
export function preference(profile: ProfileId, key: Option) {
  try {
    const val = localStorage.getItem(`coach6:${profile}:${key}`);
    return val === null ? key === 'keep' : val === '1';
  } catch {
    return key === 'keep';
  }
}
export function change(profile: ProfileId, key: Option, value: boolean) {
  localStorage.setItem(`coach6:${profile}:${key}`, value ? '1' : '0');
  window.dispatchEvent(new Event('coach-options'));
}
export function announce(message: string) {
  if (window.Coach6) {
    window.Coach6.say(message);
    return;
  }
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const voice = new SpeechSynthesisUtterance(message);
  voice.lang = 'fr-FR';
  const local = speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith('fr'));
  if (!local) return;
  voice.voice = local;
  speechSynthesis.speak(voice);
}
export async function saveAutomatically(s: WorkoutSession) {
  if (!s.completedAt || s.abandonedAt) return;
  try {
    if (!window.Coach6?.hasFolder(s.profileId)) return;
    window.Coach6.backup(s.profileId, await exportProfileData(s.profileId));
  } catch {
    window.dispatchEvent(new CustomEvent('coach-message', { detail: 'Sauvegarde automatique impossible.' }));
  }
}
export function sendBlob(file: Blob, name: string, share = false) {
  if (window.Coach6) {
    const reader = new FileReader();
    reader.onload = () =>
      window.Coach6?.send(name, file.type.split(';')[0], String(reader.result).split(',')[1], share);
    reader.readAsDataURL(file);
  } else {
    const link = document.createElement('a');
    link.download = name;
    link.href = URL.createObjectURL(file);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  }
}
