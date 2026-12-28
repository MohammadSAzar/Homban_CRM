import { useState } from 'react';
import { NumericInput, type NumericProps } from './NumericInput';
import { formatToman, moneySuggestions, type MoneyContext } from './money';
import './money.css';

type Props = NumericProps & { context: MoneyContext };

export function MoneyInput({ context, ...props }: Props) {
  const [editing, setEditing] = useState(false);
  const formatted = formatToman(props.value);
  const preview = editing ? '' : formatted;
  const [showOptions, setShowOptions] = useState(false);
  const amounts = showOptions ? moneySuggestions(props.value, context) : [];
  const confirmable = Boolean(formatted) && props.value.split('.')[0].replace(/^0+/, '').length <= 18;
  const current = formatted || formatToman(props.value.replace(/\.$/, ''));

  function finish(button: HTMLButtonElement) {
    // Some touch browsers leave the text field focused when tapping a button.
    button.focus({ preventScroll: true });
    setEditing(false);
    setShowOptions(false);
  }
  return <div className="money-input" onBlur={event => {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setShowOptions(false);
  }}>
    <div className="money-field">
      <NumericInput {...props} mode="decimal" grouped preview={preview}
        onFocus={event => { setEditing(true); setShowOptions(true); props.onFocus?.(event); }}
        onBlur={event => { setEditing(false); props.onBlur?.(event); }}/>
      {preview && <span aria-hidden="true">{preview}</span>}
    </div>
    {showOptions && confirmable ?
      <button type="button" className="money-confirm" onMouseDown={event => event.preventDefault()}
        onClick={event => finish(event.currentTarget)}>
        <span className="money-confirm-label"><span aria-hidden="true">✓</span> تأیید مبلغ فعلی</span>
        <bdi className="money-current">{formatted}</bdi>
      </button> :
      editing && current && <output className="money-current" htmlFor={props.id}>{current}</output>}
    {amounts.length > 0 && <div role="group" aria-label="مبلغ‌های پیشنهادی به تومان" className="money-options">
      {amounts.map(amount => <button key={amount} type="button" className="secondary-button"
        onMouseDown={event => event.preventDefault()}
        onClick={event => {
          finish(event.currentTarget);
          props.onValueChange(amount);
        }}>{formatToman(amount)}</button>)}
    </div>}
  </div>;
}
