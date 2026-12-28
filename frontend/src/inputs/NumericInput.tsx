import { useRef, type ComponentPropsWithoutRef } from 'react';
import { displayNumber, normalizeNumber, ungroup } from './numbers';

export type NumericProps = Omit<ComponentPropsWithoutRef<'input'>,
  'type' | 'dir' | 'value' | 'defaultValue' | 'inputMode' | 'onChange' | 'onPaste'> & {
  value: string;
  onValueChange: (raw: string) => void;
};

type Props = NumericProps & { mode: 'integer' | 'decimal'; grouped?: boolean; preview?: string };

// Map positions by significant characters so regrouping never jumps to the end.
function offset(display: string, count: number) {
  let index = 0;
  while (count > 0 && index < display.length) {
    if (display[index] !== '٬') count--;
    index++;
  }
  return index;
}

function selection(input: HTMLInputElement) {
  return [input.selectionStart ?? 0, input.selectionEnd ?? 0, input.selectionDirection ?? 'none'] as const;
}

export function NumericInput({ value, mode, grouped = false, preview, onValueChange, ...props }: Props) {
  const previous = useRef<ReturnType<typeof selection> | null>(null);
  const display = displayNumber(value, grouped);
  const syntax = mode === 'integer' ? /^\d*$/ : /^\d*(?:\.\d*)?$/;

  function commit(input: HTMLInputElement, raw: string, start: number, end = start) {
    const next = displayNumber(raw, grouped);
    const direction = input.selectionDirection ?? 'none';
    if (input.value !== next) input.value = next;
    input.setSelectionRange(offset(next, start), offset(next, end), direction);
    previous.current = selection(input);
    if (raw !== value) onValueChange(raw);
  }

  return <input {...props} type="text" dir={preview ? "rtl" : "ltr"} inputMode={mode === 'integer' ? 'numeric' : 'decimal'}
    value={preview || display}
    onSelect={event => { previous.current = selection(event.currentTarget); }}
    onBeforeInput={event => {
      previous.current = selection(event.currentTarget);
      if (!event.data) return;
      const [start, end] = previous.current;
      const candidate = display.slice(0, start).replace(/٬/g, '') + event.data + display.slice(end).replace(/٬/g, '');
      if (!syntax.test(normalizeNumber(candidate))) event.preventDefault();
    }}
    onPaste={event => {
      event.preventDefault();
      const input = event.currentTarget;
      const paste = ungroup(normalizeNumber(event.clipboardData.getData('text/plain').trim()));
      if (!paste || !syntax.test(paste)) return;
      const [start, end] = selection(input);
      const left = display.slice(0, start).replace(/٬/g, '').length;
      const right = display.slice(0, end).replace(/٬/g, '').length;
      const raw = value.slice(0, left) + paste + value.slice(right);
      if (syntax.test(raw)) commit(input, raw, left + paste.length);
    }}
    onChange={event => {
      const input = event.currentTarget;
      const [start, end] = selection(input);
      const text = normalizeNumber(input.value);
      const logical = (position: number) => text.slice(0, position).replace(/,/g, '').length;
      const raw = text.replace(/,/g, '');
      const inputType = event.nativeEvent instanceof InputEvent ? event.nativeEvent.inputType : '';
      // Removing an automatic separator should move through it, not trap the caret.
      if (grouped && raw === value && input.value.length < display.length && inputType.startsWith('delete')) {
        input.value = display;
        const caret = inputType === 'deleteContentForward' ? start + 1 : start;
        input.setSelectionRange(caret, caret);
        return;
      }
      if (!syntax.test(raw) || (!grouped && text.includes(',')) ||
          (text.includes(',') && !display.includes('٬') && ungroup(text) === null)) {
        input.value = display;
        const fallback = Math.max(0, start - (text.length - display.length));
        const [from, to, direction] = previous.current ?? [fallback, fallback, 'none'] as const;
        input.setSelectionRange(from, to, direction);
        return;
      }
      commit(input, raw, logical(start), logical(end));
    }}/>;
}
