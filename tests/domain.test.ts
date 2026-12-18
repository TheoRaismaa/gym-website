import { describe, expect, it } from 'vitest';
import { CATALOG, CORE_IDS, tiktokAppSearchUrl, tiktokSearchUrl } from '../src/domain/catalog';
import { nextRoutine } from '../src/domain/rotation';
import { STARTER_PLANS } from '../src/domain/starters';
import type { RoutineRow, WorkoutRow } from '../src/domain/types';
import { cleanVideoUrl, tiktokPlayerUrl } from '../src/domain/video';

const base = { updated_at: '2026-01-01T00:00:00Z', deleted: false, notes: '' };
const routine = (id: string, position: number, extra = {}): RoutineRow => ({ ...base, id, name: id, position, in_rotation: true, ...extra });
const workout = (routine_id: string | null, day: number, extra = {}): WorkoutRow => ({
  ...base, id: `${routine_id}${day}`, name: '', routine_id,
  started_at: `2026-01-0${day}T10:00:00Z`, finished_at: `2026-01-0${day}T11:00:00Z`, ...extra,
});

describe('rotation', () => {
  const routines = [routine('b', 2), routine('a', 1), routine('c', 3)];
  it('starts with the first routine', () => expect(nextRoutine(routines, [])?.id).toBe('a'));
  it('follows the last finished routine', () =>
    expect(nextRoutine(routines, [workout('b', 3), workout('a', 2)])?.id).toBe('c'));
  it('wraps around', () => expect(nextRoutine(routines, [workout('c', 3)])?.id).toBe('a'));
  it('ignores empty, unfinished and deleted workouts', () =>
    expect(nextRoutine(routines, [
      workout('a', 1), workout(null, 2), workout('b', 3, { finished_at: null }), workout('b', 4, { deleted: true }),
    ])?.id).toBe('b'));
  it('skips routines outside the rotation', () =>
    expect(nextRoutine([routine('a', 1), routine('x', 2, { in_rotation: false }), routine('c', 3)], [workout('a', 1)])?.id).toBe('c'));
  it('suggests nothing without routines', () => expect(nextRoutine([], [])).toBeNull());
});

describe('built-in content', () => {
  const ids = CATALOG.map((e) => e.id);
  it('has unique ids', () => expect(new Set(ids).size).toBe(ids.length));
  it('includes every core and every starter exercise', () => {
    const used = STARTER_PLANS.flatMap((p) => p.routines.flatMap((r) => r.exercises.map(([id]) => id)));
    expect([...CORE_IDS, ...used].filter((id) => !ids.includes(id))).toEqual([]);
  });
  it('gives every exercise instructions and a main muscle that is not also secondary', () => {
    for (const e of CATALOG) {
      expect(e.instructions.length, e.id).toBeGreaterThanOrEqual(3);
      expect(e.primary.length, e.id).toBeGreaterThan(0);
      expect(e.secondary.filter((m) => e.primary.includes(m)), e.id).toEqual([]);
    }
  });
});

describe('video links', () => {
  it('refuses anything but https', () => {
    expect(cleanVideoUrl('javascript:alert(1)')).toBeNull();
    expect(cleanVideoUrl('http://example.com')).toBeNull();
  });
  it('only embeds full links on the real TikTok domain', () => {
    expect(tiktokPlayerUrl('https://www.tiktok.com/@someone/video/123?x=1')).toBe('https://www.tiktok.com/player/v1/123');
    expect(tiktokPlayerUrl('https://vm.tiktok.com/abc/')).toBeNull();
    expect(tiktokPlayerUrl('https://eviltiktok.com/@a/video/123')).toBeNull();
  });
  it('falls back to a search', () => expect(tiktokSearchUrl('Hip thrust')).toContain('search?q=Hip%20thrust'));
  it('keeps special characters in a name inside the search', () =>
    expect(tiktokAppSearchUrl('Dips & rows')).toBe('snssdk1233://search?keyword=Dips%20%26%20rows%20exercise%20form'));
});
