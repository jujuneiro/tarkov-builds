import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';
import './AuthPanel.css';

export default function AuthPanel({ onSessionChange, onOpenProfile }) {
  const [session, setSession] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [canResendConfirmation, setCanResendConfirmation] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!supabase) return undefined;
    let alive = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      onSessionChange?.(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      onSessionChange?.(nextSession?.user ?? null);

      if (event === 'SIGNED_OUT') {
        setOpen(false);
        setView('login');
        setUsername('');
        setEmail('');
        setPassword('');
        setConfirmPassword('');
        setCanResendConfirmation(false);
      }

      if (event === 'PASSWORD_RECOVERY') {
        setView('recovery');
        setOpen(true);
        setMessage('');
        setError('');
        setPassword('');
        setConfirmPassword('');
      }
    });

    return () => {
      alive = false;
      listener.subscription.unsubscribe();
    };
  }, [onSessionChange]);

  useEffect(() => {
    let alive = true;

    async function checkRole() {
      if (!session?.user?.id) {
        setIsAdmin(false);
        return;
      }

      const { data, error: roleError } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', session.user.id)
        .eq('role', 'admin')
        .maybeSingle();

      if (alive) setIsAdmin(!roleError && Boolean(data));
    }

    checkRole();
    return () => { alive = false; };
  }, [session?.user?.id]);

  useEffect(() => {
    if (!session || !message || open) return;
    const timeout = setTimeout(() => setMessage(''), 3000);
    return () => clearTimeout(timeout);
  }, [session, message, open]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');

    try {
      if (view === 'signup') {
        const { data, error: authError } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
            data: { username: username.trim() || email.split('@')[0] },
          },
        });

        if (authError) throw authError;

        setMessage(
          data.session
            ? 'Аккаунт создан. Добро пожаловать!'
            : 'Проверь почту и подтверди регистрацию. Затем войди в аккаунт.'
        );

        setCanResendConfirmation(!data.session);
        if (data.session) { setPassword(''); setOpen(false); }
      } else if (view === 'reset') {
        const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        });

        if (authError) throw authError;

        setMessage('Письмо для восстановления пароля отправлено, если такой аккаунт существует.');
      } else if (view === 'recovery') {
        if (password.length < 6) {
          throw new Error('Пароль должен содержать не менее 6 символов.');
        }

        if (password !== confirmPassword) {
          throw new Error('Пароли не совпадают.');
        }

        const { error: authError } = await supabase.auth.updateUser({ password });

        if (authError) throw authError;

        setPassword('');
        setConfirmPassword('');
        setView('login');
        setMessage('Пароль успешно изменён. Теперь можно войти с новым паролем.');

        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) throw signOutError;

        setSession(null);
        setIsAdmin(false);
        setOpen(true);
      } else {
        const { error: authError } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (authError) throw authError;

        setPassword('');
        setMessage('Вход выполнен.');
        setOpen(false);
      }
    } catch (err) {
      setError(err.message || 'Не удалось выполнить операцию.');
    } finally {
      setBusy(false);
    }
  }

  async function resendConfirmation() {
    if (!email.trim()) {
      setError('\u0423\u043a\u0430\u0436\u0438 \u0430\u0434\u0440\u0435\u0441 \u044d\u043b\u0435\u043a\u0442\u0440\u043e\u043d\u043d\u043e\u0439 \u043f\u043e\u0447\u0442\u044b.');
      return;
    }

    setBusy(true);
    setError('');
    setMessage('');

    try {
      const { error: authError } = await supabase.auth.resend({
        type: 'signup',
        email: email.trim(),
        options: {
          emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        },
      });

      if (authError) throw authError;
      setMessage('\u041f\u0438\u0441\u044c\u043c\u043e \u043f\u043e\u0434\u0442\u0432\u0435\u0440\u0436\u0434\u0435\u043d\u0438\u044f \u043e\u0442\u043f\u0440\u0430\u0432\u043b\u0435\u043d\u043e \u043f\u043e\u0432\u0442\u043e\u0440\u043d\u043e. \u041f\u0440\u043e\u0432\u0435\u0440\u044c \u043f\u043e\u0447\u0442\u0443 \u0438 \u043f\u0430\u043f\u043a\u0443 \u00ab\u0421\u043f\u0430\u043c\u00bb.');
    } catch (err) {
      setError(err.message || '\u041d\u0435 \u0443\u0434\u0430\u043b\u043e\u0441\u044c \u043e\u0442\u043f\u0440\u0430\u0432\u0438\u0442\u044c \u043f\u0438\u0441\u044c\u043c\u043e \u043f\u043e\u0432\u0442\u043e\u0440\u043d\u043e.');
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    setBusy(true);
    setError('');

    const { error: authError } = await supabase.auth.signOut();

    if (authError) {
      setError(authError.message);
    } else {
      setSession(null);
      setIsAdmin(false);
      setOpen(false);
      setMessage('');
    }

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
            <span className="tl-account-avatar">
              {(session.user.user_metadata?.username || session.user.email || 'U').slice(0, 1).toUpperCase()}
            </span>
            <span className="tl-account-copy">
              <b>{session.user.user_metadata?.username || session.user.email?.split('@')[0]}</b>
              <small>{isAdmin ? 'АДМИНИСТРАТОР' : 'ИГРОК'}</small>
            </span>
            <span className="tl-account-chevron">⌄</span>
          </button>

          {open && (
            <div className="tl-account-menu">
              {error && <p role="alert" className="tl-auth-error">{error}</p>}
              <div className="tl-account-email">{session.user.email}</div>
              {isAdmin && <span className="tl-admin-label">ПРАВА АДМИНИСТРАТОРА</span>}
              <button onClick={() => { setOpen(false); onOpenProfile?.(); }}>Открыть профиль</button>
              <button onClick={signOut} disabled={busy}>Выйти из аккаунта</button>
            </div>
          )}
        </div>
      ) : (
        <button
          className="tl-login-button"
          onClick={() => {
            setOpen(true);
            setView('login');
            setMessage('');
            setError('');
          }}
        >
          ВОЙТИ / РЕГИСТРАЦИЯ
        </button>
      )}

      {open && (!session || view === 'recovery') && (
        <div
          className="tl-auth-backdrop"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <section className="tl-auth-modal" role="dialog" aria-modal="true" aria-labelledby="tl-auth-title">
            <button className="tl-auth-close" onClick={() => setOpen(false)} aria-label="Закрыть">×</button>
            <div className="tl-auth-kicker">TACTICAL LAB / ACCOUNT</div>

            <h2 id="tl-auth-title">
              {view === 'signup'
                ? 'Создать аккаунт'
                : view === 'recovery'
                  ? 'Новый пароль'
                  : view === 'reset'
                    ? 'Восстановление пароля'
                    : 'Вход в систему'}
            </h2>

            <p>Сохраняй прогресс и настройки между устройствами.</p>

            <form onSubmit={submit}>
              {view === 'signup' && (
                <label>
                  НИКНЕЙМ
                  <input
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Как к тебе обращаться"
                    maxLength={32}
                  />
                </label>
              )}

              {view !== 'recovery' && (
                <label>
                  ЭЛЕКТРОННАЯ ПОЧТА
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                  />
                </label>
              )}

              {(view === 'login' || view === 'signup' || view === 'recovery') && (
                <label>
                  {view === 'recovery' ? 'НОВЫЙ ПАРОЛЬ' : 'ПАРОЛЬ'}
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete={view === 'login' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Не менее 6 символов"
                  />
                </label>
              )}

              {view === 'recovery' && (
                <label>
                  ПОВТОРИТЕ НОВЫЙ ПАРОЛЬ
                  <input
                    type="password"
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Повторите пароль"
                  />
                </label>
              )}

              {error && <div className="tl-auth-error">{error}</div>}
              {message && <div className="tl-auth-message">{message}</div>}

              <button className="tl-auth-submit" disabled={busy}>
                {busy
                  ? 'ПОДОЖДИ…'
                  : view === 'signup'
                    ? 'ЗАРЕГИСТРИРОВАТЬСЯ'
                    : view === 'recovery'
                      ? 'СОХРАНИТЬ НОВЫЙ ПАРОЛЬ'
                      : view === 'reset'
                        ? 'ОТПРАВИТЬ ПИСЬМО'
                        : 'ВОЙТИ'}
              </button>
            </form>

            <div className="tl-auth-links">
              {view === 'signup' && canResendConfirmation && (
                <button type="button" onClick={resendConfirmation} disabled={busy}>
                  {busy ? '\u041e\u0422\u041f\u0420\u0410\u0412\u041b\u042f\u0415\u041c\u2026' : '\u041e\u0422\u041f\u0420\u0410\u0412\u0418\u0422\u042c \u041f\u0418\u0421\u042c\u041c\u041e \u041f\u041e\u0412\u0422\u041e\u0420\u041d\u041e'}
                </button>
              )}
              {view === 'login' && (
                <button onClick={() => { setView('reset'); setMessage(''); setError(''); }}>
                  Забыли пароль?
                </button>
              )}

              {view !== 'login' && view !== 'recovery' && (
                <button onClick={() => { setView('login'); setMessage(''); setError(''); }}>
                  Вернуться ко входу
                </button>
              )}

              {view === 'login' && (
                <button onClick={() => { setView('signup'); setCanResendConfirmation(false); setMessage(''); setError(''); }}>
                  Создать аккаунт
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {message && session && <span role="status" className="tl-auth-toast">{message}</span>}
    </div>
  );
}
