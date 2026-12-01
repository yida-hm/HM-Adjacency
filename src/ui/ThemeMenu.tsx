import { useEffect, useRef, useState } from 'react';
import { applyTheme, onSystemChange, readChoice, saveChoice, type ThemeChoice } from './theme';

const CHOICES: { id: ThemeChoice; label: string; note: string }[] = [
  { id: 'system', label: 'Match this computer', note: 'Light or dark, as the computer is set' },
  { id: 'light', label: 'Light', note: '' },
  { id: 'dark', label: 'Dark', note: 'Drawings stay on a white sheet, as they download' },
];

/** The top bar's Appearance button: light, dark or match the computer. */
export function ThemeMenu() {
  const [choice, setChoice] = useState<ThemeChoice>(readChoice);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    applyTheme(choice);
    return choice === 'system' ? onSystemChange(() => applyTheme('system')) : undefined;
  }, [choice]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [open]);

  function pick(c: ThemeChoice) {
    saveChoice(c);
    setChoice(c);
    setOpen(false);
  }

  const current = CHOICES.find((c) => c.id === choice)!;
  return (
    <div className="menu" ref={ref}>
      <button className="btn quiet icon" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu"
        title={`Appearance: ${current.label.toLowerCase()}`} aria-label={`Appearance: ${current.label}`}>
        <ThemeIcon choice={choice} />
      </button>
      {open && (
        <div className="menu-list narrow" role="menu" aria-label="Appearance">
          {CHOICES.map((c) => (
            <button key={c.id} role="menuitemradio" aria-checked={c.id === choice} className={c.id === choice ? 'on' : ''} onClick={() => pick(c.id)}>
              <ThemeIcon choice={c.id} />
              <span><b>{c.label}</b>{c.note && <small>{c.note}</small>}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ThemeIcon({ choice }: { choice: ThemeChoice }) {
  return (
    <svg className="theme-icon" width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {choice === 'light' && (
        <>
          <circle cx={12} cy={12} r={4.5} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <line key={a} x1={12} y1={2.5} x2={12} y2={4.5} transform={`rotate(${a} 12 12)`} />
          ))}
        </>
      )}
      {choice === 'dark' && <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z" />}
      {choice === 'system' && (
        <>
          <circle cx={12} cy={12} r={8.5} />
          <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
