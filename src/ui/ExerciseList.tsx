import { useState, type ReactNode } from 'react';
import type { Library } from '../data/queries';
import { EQUIPMENT, MUSCLES, MUSCLE_IDS, type EquipmentId, type MuscleId } from '../domain/muscles';
import type { Exercise } from '../domain/types';
import { Icon } from './Icon';
import { Sheet } from './Sheet';

export const muscleNames = (ids: MuscleId[]) => ids.map((m) => MUSCLES[m]?.name ?? m).join(', ');

/** Search and filters, shared by the library and the picker. */
export function ExerciseList({ library, row }: { library: Library; row: (exercise: Exercise) => ReactNode }) {
  const [query, setQuery] = useState('');
  const [muscle, setMuscle] = useState<MuscleId | ''>('');
  const [equipment, setEquipment] = useState<EquipmentId | ''>('');
  const [favorites, setFavorites] = useState(false);

  const words = query.toLowerCase().replaceAll('-', ' ').split(/\s+/).filter(Boolean);
  const found = library.list.filter((e) => {
    const text = `${e.name} ${muscleNames([...e.primary, ...e.secondary])} ${EQUIPMENT[e.equipment]}`.toLowerCase().replaceAll('-', ' ');
    return (
      words.every((w) => text.includes(w)) &&
      (!muscle || e.primary.includes(muscle) || e.secondary.includes(muscle)) &&
      (!equipment || e.equipment === equipment) &&
      (!favorites || library.pref(e.id)?.favorite)
    );
  });
  // Exercises that mainly train the chosen muscle come first.
  if (muscle) found.sort((a, b) => Number(b.primary.includes(muscle)) - Number(a.primary.includes(muscle)));

  return (
    <div className="stack">
      <input type="search" aria-label="Search exercises" placeholder="Search exercises" value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="filters">
        <select aria-label="Muscle" value={muscle} onChange={(e) => setMuscle(e.target.value as MuscleId | '')}>
          <option value="">All muscles</option>
          {MUSCLE_IDS.map((m) => <option key={m} value={m}>{MUSCLES[m].name}</option>)}
        </select>
        <select aria-label="Equipment" value={equipment} onChange={(e) => setEquipment(e.target.value as EquipmentId | '')}>
          <option value="">All equipment</option>
          {Object.entries(EQUIPMENT).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </div>
      <label className="check"><input type="checkbox" checked={favorites} onChange={(e) => setFavorites(e.target.checked)} />Favorites only</label>
      <p className="sr" role="status">{found.length} exercises</p>
      {found.length ? (
        <ul className="list">{found.map((e) => <li key={e.id}>{row(e)}</li>)}</ul>
      ) : (
        <p className="empty muted">No exercises match. Try fewer filters or another word.</p>
      )}
    </div>
  );
}

export function ExercisePicker({ title, library, onPick, onClose }: {
  title: string; library: Library; onPick: (exercise: Exercise) => void; onClose: () => void;
}) {
  return (
    <Sheet title={title} onClose={onClose}>
      <ExerciseList library={library} row={(e) => (
        <button className="list-link" onClick={() => { onPick(e); onClose(); }}>
          <span className="grow"><strong>{e.name}</strong><span className="small muted">{muscleNames(e.primary)} · {EQUIPMENT[e.equipment]}</span></span>
          {library.pref(e.id)?.favorite && <><Icon name="star" filled /><span className="sr">Favorite</span></>}
        </button>
      )} />
    </Sheet>
  );
}
