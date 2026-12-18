import { useEffect, useState, useSyncExternalStore } from 'react';

export interface Rest {
  label: string;
  total: number;
  /** A clock time, not a countdown, so the timer is right after a refresh or a locked screen. */
  endsAt: number;
  pausedLeft: number | null;
}

const KEY = 'gym-rest';
const listeners = new Set<() => void>();
let rest: Rest | null = read();
let audio: AudioContext | null = null;

function read(): Rest | null {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Rest | null;
    return stored && (stored.pausedLeft !== null || stored.endsAt > Date.now()) ? stored : null;
  } catch {
    return null;
  }
}

function set(next: Rest | null) {
  rest = next;
  if (next) localStorage.setItem(KEY, JSON.stringify(next));
  else localStorage.removeItem(KEY);
  listeners.forEach((fn) => fn());
}

const leftMs = (r: Rest) => r.pausedLeft ?? r.endsAt - Date.now();

export function startRest(label: string, seconds: number) {
  // Browsers only allow sound that was unlocked by a tap, and completing a set is a tap.
  audio ??= typeof AudioContext === 'undefined' ? null : new AudioContext();
  void audio?.resume();
  set(seconds > 0 ? { label, total: seconds, endsAt: Date.now() + seconds * 1000, pausedLeft: null } : null);
}
export const stopRest = () => set(null);

export function adjustRest(seconds: number) {
  if (!rest) return;
  const left = leftMs(rest) + seconds * 1000;
  if (left <= 0) return stopRest();
  set({
    ...rest,
    total: Math.max(rest.total, Math.ceil(left / 1000)),
    endsAt: Date.now() + left,
    pausedLeft: rest.pausedLeft === null ? null : left,
  });
}

export function togglePause() {
  if (!rest) return;
  const left = leftMs(rest);
  set(rest.pausedLeft === null ? { ...rest, pausedLeft: left } : { ...rest, pausedLeft: null, endsAt: Date.now() + left });
}

function beep() {
  navigator.vibrate?.([200, 100, 200]);
  if (!audio || audio.state !== 'running') return;
  for (const delay of [0, 0.25, 0.5]) {
    const tone = audio.createOscillator();
    const volume = audio.createGain();
    tone.frequency.value = 880;
    volume.gain.setValueAtTime(0.25, audio.currentTime + delay);
    volume.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + delay + 0.18);
    tone.connect(volume).connect(audio.destination);
    tone.start(audio.currentTime + delay);
    tone.stop(audio.currentTime + delay + 0.2);
  }
}

export function useRest() {
  const current = useSyncExternalStore(
    (fn) => (listeners.add(fn), () => void listeners.delete(fn)),
    () => rest,
  );
  const [, tick] = useState(0);
  useEffect(() => {
    if (!current || current.pausedLeft !== null) return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [current]);
  return current && { ...current, left: Math.max(0, Math.ceil(leftMs(current) / 1000)), paused: current.pausedLeft !== null };
}

/** Signals the end of a rest. Used once, around all screens, so it also works while reading instructions. */
export function useRestAlarm() {
  useEffect(() => {
    const id = setInterval(() => {
      if (rest && rest.pausedLeft === null && leftMs(rest) <= 0) {
        beep();
        stopRest();
      }
    }, 250);
    return () => clearInterval(id);
  }, []);
}

export const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
