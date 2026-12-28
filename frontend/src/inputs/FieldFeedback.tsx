import { useState, type ReactNode } from 'react';
import './feedback.css';

export function FieldFeedback({ id, label, error, children, wide }: {
  id: string; label: string; error?: string; children: ReactNode; wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return <div className={'field-feedback' + (wide ? ' wide' : '')}
    onFocus={() => setOpen(true)}
    onBlur={event => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}
    onKeyDown={event => { if (event.key === 'Escape') setOpen(false); }}>
    {children}
    {error && <>
      <button type="button" className="field-warning" aria-label={'خطای ' + label}
        aria-controls={id} aria-expanded={open} aria-describedby={id}
        onClick={event => { event.currentTarget.focus(); setOpen(true); }}>!</button>
      <span className="field-popover" id={id} hidden={!open}>{error}</span>
    </>}
  </div>;
}
