import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/fraunces';
import './styles.css';
import App from './App';

// Back-compat: migrate legacy Tessera localStorage keys once (old name → TarasKit).
try {
  const legacyPrefix = 'tessera:';
  const nextPrefix = 'taraskit:';
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (!key?.startsWith(legacyPrefix)) continue;
    const next = `${nextPrefix}${key.slice(legacyPrefix.length)}`;
    if (window.localStorage.getItem(next) === null) {
      const value = window.localStorage.getItem(key);
      if (value !== null) window.localStorage.setItem(next, value);
    }
  }
} catch {
  // storage is best-effort
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
