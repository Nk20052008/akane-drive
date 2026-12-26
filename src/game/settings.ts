import { DEFAULT_BINDINGS, type PersistentSettings } from './types';

const STORAGE_KEY = 'akane_drive_save_v2';

export function createDefaultSettings(): PersistentSettings {
  return {
    hasSavedSession: false,
    graphics: 'high',
    volumes: { master: 0.78, engine: 0.85, ambience: 0.75, radio: 0.65 },
    bindings: { ...DEFAULT_BINDINGS },
    vehicleId: 'akane_gtr',
    paintId: 'white',
    timeOfDay: 'golden',
    weather: 'sakura',
    autoTimeCycle: false,
    odometerKm: 0,
    bestLapSec: null,
    collectedStamps: [],
    totalDriftScore: 0,
  };
}

export function loadSettings(): PersistentSettings {
  const def = createDefaultSettings();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<PersistentSettings>;
    return {
      ...def,
      ...parsed,
      volumes: { ...def.volumes, ...(parsed.volumes ?? {}) },
      bindings: { ...def.bindings, ...(parsed.bindings ?? {}) },
      collectedStamps: Array.isArray(parsed.collectedStamps) ? parsed.collectedStamps : [],
    };
  } catch {
    return def;
  }
}

export function saveSettings(s: PersistentSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage quota or private-browsing errors cleanly
  }
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'SPACE';
  if (code === 'Escape') return 'ESC';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'SHIFT';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  return code.toUpperCase();
}
