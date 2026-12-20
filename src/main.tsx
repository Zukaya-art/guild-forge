import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import '@fontsource/dotgothic16/400.css';
import '@fontsource/press-start-2p/400.css';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  try {
    registerSW({ immediate: true, onRegisterError: () => { /* SW 非対応環境では無視 */ } });
  } catch {
    /* noop */
  }
}
