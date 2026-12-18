import { Link, NavLink, Route, Routes, useLocation } from 'react-router';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useEffect, useRef, type ReactNode } from 'react';
import { APP_NAME } from '../config';
import { useActiveWorkout, useHasData } from '../data/queries';
import { ExerciseDetail, Exercises } from '../screens/Exercises';
import { Login } from '../screens/Login';
import { Muscles } from '../screens/Muscles';
import { Progress } from '../screens/Progress';
import { RoutineEdit, Routines } from '../screens/Routines';
import { Settings } from '../screens/Settings';
import { Today } from '../screens/Today';
import { Workout } from '../screens/Workout';
import { WorkoutDetail } from '../screens/WorkoutDetail';
import { Icon } from '../ui/Icon';
import { CrashScreen } from './CrashScreen';
import { SyncBadge } from '../ui/SyncBadge';
import { useRestAlarm } from './restTimer';
import { SessionProvider, useSession } from './session';

export function App() {
  // Registered before login, so the app is stored for offline use and can update from the login page too.
  const { needRefresh: [updateReady], updateServiceWorker } = useRegisterSW();
  const banner = updateReady && (
    <div className="banner" role="status">
      <span>A new version is ready.</span>
      <button className="btn primary" onClick={() => void updateServiceWorker(true)}>Update now</button>
    </div>
  );
  return (
    <CrashScreen>
      <SessionProvider login={<>{banner}<Login /></>}><Shell banner={banner} /></SessionProvider>
    </CrashScreen>
  );
}

function Shell({ banner }: { banner: ReactNode }) {
  const active = useActiveWorkout();
  const { pathname } = useLocation();
  const main = useRef<HTMLElement>(null);
  // Braces matter: newer browsers return a promise here, and React would call it as a cleanup function.
  useEffect(() => {
    window.scrollTo(0, 0);
    main.current?.scrollTo(0, 0);
  }, [pathname]);
  useEffect(() => {
    // On a phone only <main> scrolls. iPhones move the whole page for the keyboard, and can leave it there.
    const view = window.visualViewport;
    const settle = () => {
      if (matchMedia('(max-width: 899px)').matches && view!.scale === 1 && view!.height >= window.innerHeight - 1) window.scrollTo(0, 0);
    };
    view?.addEventListener('resize', settle);
    return () => view?.removeEventListener('resize', settle);
  }, []);
  useRestAlarm();
  const { signOut } = useSession();
  const ready = useHasData();
  const logging = pathname === '/workout' && active;

  if (!ready) {
    return ready === undefined ? null : (
      <div className="page">
        <h1>Getting your data…</h1>
        <p className="muted">This happens once after you log in, and needs a connection.</p>
        <SyncBadge />
        <button className="btn start" onClick={() => void signOut()}>Log out</button>
      </div>
    );
  }

  return (
    <div className="app">
      <main ref={main}>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/workout" element={<Workout />} />
          <Route path="/routines" element={<Routines />} />
          <Route path="/routines/:id" element={<RoutineEdit />} />
          <Route path="/muscles" element={<Muscles />} />
          <Route path="/progress" element={<Progress />} />
          <Route path="/workouts/:id" element={<WorkoutDetail />} />
          <Route path="/exercises" element={<Exercises />} />
          <Route path="/exercises/:id" element={<ExerciseDetail />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<div className="page"><h1>Page not found</h1><Link className="btn" to="/">Go to Today</Link></div>} />
        </Routes>
      </main>
      {/* At the bottom, within reach of a thumb. Never during a workout. */}
      {active === null && banner}
      {active && !logging && (
        <Link className="resume" to="/workout"><span>Resume {active.name}</span><Icon name="next" /></Link>
      )}
      <nav className="nav" aria-label="Main" data-hidden={!!logging}>
        <div className="brand">{APP_NAME}</div>
        <NavLink to="/" end><Icon name="today" />Today</NavLink>
        <NavLink to="/routines"><Icon name="routines" />Routines</NavLink>
        <NavLink to="/muscles"><Icon name="muscles" />Muscles</NavLink>
        <NavLink to="/progress"><Icon name="progress" />Progress</NavLink>
        <NavLink to="/exercises"><Icon name="exercises" />Exercises</NavLink>
        {/* Six don't fit on a phone. There, Settings is at the top of Today. */}
        <NavLink to="/settings" className="wide-only"><Icon name="settings" />Settings</NavLink>
      </nav>
    </div>
  );
}
