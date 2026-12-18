import '@fontsource-variable/archivo/wdth.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router';
import { App } from './app/App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Hash addresses need no server rules, so deep links work on GitHub Pages and offline. */}
    <HashRouter><App /></HashRouter>
  </StrictMode>,
);
