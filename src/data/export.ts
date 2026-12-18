import { APP_NAME } from '../config';
import { CATALOG } from '../domain/catalog';
import { dayOf } from '../domain/dates';
import { measurementsCsv, setsCsv } from '../domain/export';
import { TABLES } from '../domain/types';
import type { GymDb } from './db';
import { live, type Library } from './queries';

export type ExportKind = 'json' | 'sets' | 'measurements';

/** Made from the data on this device, so it works offline and includes changes that haven't synced. */
export async function exportFile(db: GymDb, kind: ExportKind, library: Library): Promise<File> {
  const content = { json: 'everything', sets: 'sets', measurements: 'measurements' }[kind];
  const name = `${APP_NAME.toLowerCase()}-${content}-${dayOf(Date.now())}`;
  if (kind === 'json') {
    const tables: Record<string, unknown[]> = {};
    for (const table of TABLES) {
      tables[table] = live(await db.rows(table).toArray()).map(({ seq: _seq, deleted: _deleted, ...row }) => row);
    }
    const everything = {
      app: APP_NAME,
      format: 1,
      exported_at: new Date().toISOString(),
      // Built-in exercises are only stored by id, so their names come along.
      built_in_exercises: Object.fromEntries(CATALOG.map((e) => [e.id, e.name])),
      tables,
    };
    return new File([JSON.stringify(everything, null, 2)], `${name}.json`, { type: 'application/json' });
  }
  const csv = kind === 'measurements'
    ? measurementsCsv(await db.rows('body_measurements').toArray())
    : setsCsv(
      await db.rows('workouts').toArray(), await db.rows('workout_exercises').toArray(), await db.rows('sets').toArray(),
      (id) => library.get(id).name,
    );
  return new File([csv], `${name}.csv`, { type: 'text/csv' });
}

/** An installed iPhone app can't download files the usual way, so touch devices get the share sheet, which can save to Files. */
export async function deliver(file: File) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      // Anything else: try a normal download instead.
    }
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
