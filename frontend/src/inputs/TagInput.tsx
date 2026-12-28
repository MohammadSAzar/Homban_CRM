import { useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { Icon } from '../Icon';
import './tags.css';

export type TagState = { items: string[]; text: string; editing: number | null };
type Props = Omit<ComponentPropsWithoutRef<'input'>, 'value' | 'onChange'> & {
  state: TagState;
  onUpdate: (next: TagState) => void;
  maxItems: number;
  maxChars: number;
};

export function TagInput({ state, onUpdate, maxItems, maxChars, ...input }: Props) {
  const { text, items, editing } = state;
  const ref = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState('');
  function update(next: TagState) {
    setProblem('');
    onUpdate(next);
  }
  function finish(next: string[]) {
    update({ items: next, text: '', editing: null });
    ref.current?.focus();
  }
  function save() {
    const value = text.trim();
    if (!value) setProblem('متن را وارد کنید.');
    else if (items.some((item, index) => index !== editing && item === value)) setProblem('این مورد تکراری است.');
    else if (Array.from(value).length > maxChars || /[\u0000\uD800-\uDFFF]/u.test(value))
      setProblem('متن را کوتاه یا اصلاح کنید.');
    else if (editing === null && items.length >= maxItems) setProblem('امکان افزودن مورد بیشتر نیست.');
    else return finish(editing === null ? [...items, value] : items.map((item, i) => i === editing ? value : item));
    ref.current?.focus();
  }
  const pending = editing !== null || text !== '';
  const messageId = input.id + '-message';
  return <div className="tag-editor">
    <div className="tag-entry">
      <input {...input} ref={ref} value={text} enterKeyHint="done"
        aria-invalid={problem ? true : input['aria-invalid']}
        aria-describedby={problem ? messageId : input['aria-describedby']}
        onChange={event => update({ ...state, text: event.currentTarget.value })}
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
            event.preventDefault();
            save();
          }
        }}/>
      <button type="button" className="tag-save" aria-label={editing === null ? 'افزودن دلیل' : 'ذخیره دلیل'} onClick={save}>
        {editing === null ? <Icon name="plus"/> : <span aria-hidden="true">✓</span>}
      </button>
      {editing !== null && <button type="button" aria-label="لغو ویرایش دلیل" onClick={() => finish(items)}>لغو</button>}
    </div>
    {problem && <span id={messageId} role="alert">{problem}</span>}
    {items.length > 0 && <ul>{items.map((item, index) => <li key={index}>
      <button type="button" disabled={pending} aria-label={'ویرایش ' + item} onClick={() => {
        update({ items, text: item, editing: index });
        ref.current?.focus();
      }}><bdi>{item}</bdi> ✎</button>
      <button type="button" disabled={pending} aria-label={'حذف ' + item}
        onClick={() => finish(items.filter((_, i) => i !== index))}>×</button>
    </li>)}</ul>}
  </div>;
}
