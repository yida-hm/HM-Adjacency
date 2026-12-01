import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, readChoice } from './ui/theme';
import './styles.css';

applyTheme(readChoice()); // before the first paint, so a dark page doesn't flash white

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
