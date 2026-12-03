import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';
import './AuthPanel.css';

export default function AuthPanel({ onSessionChange }) {
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) return undefined;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (alive) setSession(data.session);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      onSessionChange?.(nextSession?.user ?? null);
    });
    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [onSessionChange]);

  useEffect(() => {
    if (!message || !session) return undefined;
    const timeoutId = window.setTimeout(() => setMessage(''), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [message, session]);

  useEffect(() => {
    let alive = true;
    async function checkRole() {
      if (!session?.user) { setIsAdmin(false); return; }
      const { data, error: roleError } = await supabase
        .from('user_roles').select('role').eq('user_id', session.user.id).eq('role', 'admin').maybeSingle();
      if (alive) setIsAdmin(!roleError && Boolean(data));
    }
    checkRole();
    return () => { alive = false; };
  }, [session?.user?.id]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(''); setMessage('');
    try {
      if (view === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { data: { username: username.trim() || email.split('@')[0] } },
        });
        if (authError) throw authError;
        setMessage(data.session ? 'Аккаунт создан. Добро пожаловать!' : 'Проверь почту и подтверди регистрацию. Затем войди в аккаунт.');
        if (data.session) setOpen(false);
      } else if (view === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        });
        if (authError) throw authError;
        setMessage('Письмо для восстановления пароля отправлено, если такой аккаунт существует.');
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (authError) throw authError;
        setMessage('Вход выполнен.');
        setOpen(false);
      }
    } catch (err) {
      setError(err.message || 'Не удалось выполнить операцию.');
    } finally { setBusy(false); }
  }

  async function signOut() {
    setBusy(true); setError('');
    const { error: authError } = await supabase.auth.signOut();
    if (authError) setError(authError.message);
    else { setSession(null); setIsAdmin(false); setMessage('Вы вышли из аккаунта.'); }
    setBusy(false);
  }

  if (!isSupabaseConfigured) {
    return <div className="tl-auth"><span className="tl-auth-status">АККАУНТЫ НЕ НАСТРОЕНЫ</span></div>;
  }

  return (
    <div className="tl-auth">
      {session?.user ? (
        <div className="tl-account-wrap">
          <button className="tl-account-button" onClick={() => setOpen((v) => !v)}>
            <span className="tl-account-avatar">{(session.user.user_metadata?.username || session.user.email || 'U').slice(0, 1).toUpperCase()}</span>
            <span className="tl-account-copy"><b>{session.user.user_metadata?.username || session.user.email?.split('@')[0]}</b><small>{isAdmin ? 'АДМИНИСТРАТОР' : 'ИГРОК'}</small></span>
            <span className="tl-account-chevron">⌄</span>
          </button>
          {open && <div className="tl-account-menu">
            <div className="tl-account-email">{session.user.email}</div>
            {isAdmin && <span className="tl-admin-label">ПРАВА АДМИНИСТРАТОРА</span>}
            <button onClick={signOut} disabled={busy}>Выйти из аккаунта</button>
          </div>}
        </div>
      ) : <button className="tl-login-button" onClick={() => { setOpen(true); setView('login'); setMessage(''); setError(''); }}>ВОЙТИ / РЕГИСТРАЦИЯ</button>}

      {open && !session && <div className="tl-auth-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
        <section className="tl-auth-modal" role="dialog" aria-modal="true" aria-labelledby="tl-auth-title">
          <button className="tl-auth-close" onClick={() => setOpen(false)} aria-label="Закрыть">×</button>
          <div className="tl-auth-kicker">TACTICAL LAB / ACCOUNT</div>
          <h2 id="tl-auth-title">{view === 'signup' ? 'Создать аккаунт' : view === 'reset' ? 'Восстановление пароля' : 'Вход в систему'}</h2>
          <p>Сохраняй прогресс и настройки между устройствами.</p>
          <form onSubmit={submit}>
            {view === 'signup' && <label>НИКНЕЙМ<input value={username} onChange={(e) => setUsername(e.target.value)} placeholder="Как к тебе обращаться" maxLength={32} /></label>}
            <label>ЭЛЕКТРОННАЯ ПОЧТА<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
            {view !== 'reset' && <label>ПАРОЛЬ<input type="password" required minLength={6} autoComplete={view === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Не менее 6 символов" /></label>}
            {error && <div className="tl-auth-error">{error}</div>}
            {message && <div className="tl-auth-message">{message}</div>}
            <button className="tl-auth-submit" disabled={busy}>{busy ? 'ПОДОЖДИ…' : view === 'signup' ? 'ЗАРЕГИСТРИРОВАТЬСЯ' : view === 'reset' ? 'ОТПРАВИТЬ ПИСЬМО' : 'ВОЙТИ'}</button>
          </form>
          <div className="tl-auth-links">
            {view === 'login' && <button onClick={() => { setView('reset'); setMessage(''); setError(''); }}>Забыли пароль?</button>}
            {view !== 'login' && <button onClick={() => { setView('login'); setMessage(''); setError(''); }}>Вернуться ко входу</button>}
            {view === 'login' && <button onClick={() => { setView('signup'); setMessage(''); setError(''); }}>Создать аккаунт</button>}
          </div>
        </section>
      </div>}
      {message && session && <span className="tl-auth-toast">{message}</span>}
    </div>
  );
}
