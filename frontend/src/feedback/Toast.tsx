import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Icon } from '../Icon';
import './toast.css';

type Variant = 'success' | 'error' | 'warning' | 'info';
type Message = { variant: Variant; text: string };
type Notify = (variant: Variant, text: string) => void;
const NotifyContext = createContext<Notify | null>(null);
const MessageContext = createContext<{ message: Message | null; suspended: boolean; dismiss: () => void } | null>(null);

// Use short operation messages only. Never pass record contents or server errors.
export function useToast() {
  const notify = useContext(NotifyContext);
  if (!notify) throw new Error('ToastProvider is required');
  return notify;
}

export function ToastProvider({ children, suspended = false }: { children: ReactNode; suspended?: boolean }) {
  const [message, setMessage] = useState<Message | null>(null);
  const notify = useCallback<Notify>((variant, text) => {
    setMessage(current => current?.variant === variant && current.text === text ? current : { variant, text });
  }, []);
  const dismiss = useCallback(() => setMessage(current => current === message ? null : current), [message]);
  return <NotifyContext.Provider value={notify}>
    <MessageContext.Provider value={{ message, suspended, dismiss }}>
      {children}
    </MessageContext.Provider>
  </NotifyContext.Provider>;
}

const labels = { success: 'موفق', error: 'خطا', warning: 'هشدار', info: 'اطلاع' };

// Keep live regions mounted across navigation, outside the routed form.
export function ToastRegion() {
  const context = useContext(MessageContext);
  if (!context) throw new Error('ToastProvider is required');
  const { message, suspended, dismiss } = context;
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (!message || paused || suspended || message.variant === 'warning' || message.variant === 'error') return;
    const timer = window.setTimeout(dismiss, 4500);
    return () => window.clearTimeout(timer);
  }, [message, dismiss, paused, suspended]);
  const toast = message && <div dir="rtl" className={`toast toast-${message.variant}`}>
    <Icon name={message.variant}/>
    <span><span className="visually-hidden">{labels[message.variant]}، </span>{message.text}</span>
    <button type="button" aria-label="بستن پیام" onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)} onClick={() => { setPaused(false); dismiss(); }}>
      <Icon name="close"/>
    </button>
  </div>;
  return <>
    <div aria-live="polite" aria-atomic="true">{message?.variant !== 'error' && toast}</div>
    <div aria-live="assertive" aria-atomic="true">{message?.variant === 'error' && toast}</div>
  </>;
}
