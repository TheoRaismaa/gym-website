import { Link, NavLink, Route, Routes, useLocation } from 'react-router';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { useEffect } from 'react';
import { APP_NAME } from '../config';
import { useActiveWorkout } from '../data/queries';
import { ExerciseDetail, Exercises } from '../screens/Exercises';
import { Login } from '../screens/Login';
import { RoutineEdit, Routines } from '../screens/Routines';
import { Settings } from '../screens/Settings';
import { Today } from '../screens/Today';
import { Workout } from '../screens/Workout';
import { Icon } from '../ui/Icon';
import { CrashScreen } from './CrashScreen';
import { SessionProvider } from './session';

export const App = () => (
  <CrashScreen><SessionProvider login={<Login />}><Shell /></SessionProvider></CrashScreen>
);

function Shell() {
  const active = useActiveWorkout();
  const { pathname } = useLocation();
  const { needRefresh: [updateReady], updateServiceWorker } = useRegisterSW();
  // Braces matter: newer browsers return a promise here, and React would call it as a cleanup function.
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  const logging = pathname === '/workout' && active;

  return (
    <div className="app">
      {updateReady && active === null && (
        <div className="banner" role="status">
          <span>A new version is ready.</span>
          <button className="btn" onClick={() => void updateServiceWorker(true)}>Update now</button>
        </div>
      )}
      <main>
        <Routes>
          <Route path="/" element={<Today />} />
          <Route path="/workout" element={<Workout />} />
          <Route path="/routines" element={<Routines />} />
          <Route path="/routines/:id" element={<RoutineEdit />} />
          <Route path="/exercises" element={<Exercises />} />
          <Route path="/exercises/:id" element={<ExerciseDetail />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<div className="page"><h1>Page not found</h1><Link className="btn" to="/">Go to Today</Link></div>} />
        </Routes>
      </main>
      {active && !logging && (
        <Link className="resume" to="/workout"><span>Resume {active.name}</span><Icon name="next" /></Link>
      )}
      <nav className="nav" aria-label="Main" data-hidden={!!logging}>
        <div className="brand">{APP_NAME}</div>
        <NavLink to="/" end><Icon name="today" />Today</NavLink>
        <NavLink to="/routines"><Icon name="routines" />Routines</NavLink>
        <NavLink to="/exercises"><Icon name="exercises" />Exercises</NavLink>
        <NavLink to="/settings"><Icon name="settings" />Settings</NavLink>
      </nav>
    </div>
  );
}
