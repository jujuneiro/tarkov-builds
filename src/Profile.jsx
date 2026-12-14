import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import './Profile.css';

const PROFILE_KEY = (mode) => `tactical-lab-player-profile-${mode}`;

const TRADERS = [
  { id: 'prapor', name: 'Прапор' },
  { id: 'therapist', name: 'Терапевт' },
  { id: 'fence', name: 'Скупщик' },
  { id: 'skier', name: 'Лыжник' },
  { id: 'peacekeeper', name: 'Миротворец' },
  { id: 'mechanic', name: 'Механик' },
  { id: 'ragman', name: 'Барахольщик' },
  { id: 'jaeger', name: 'Егерь' },
  { id: 'ref', name: 'Коллекционер' },
];

const DEFAULT_PROFILE = {
  playerLevel: '',
  traders: Object.fromEntries(TRADERS.map((trader) => [trader.id, ''])),
  traderReputation: Object.fromEntries(TRADERS.map((trader) => [trader.id, ''])),
};

function normalizeProfile(saved) {
  return {
    ...DEFAULT_PROFILE,
    ...saved,
    traders: { ...DEFAULT_PROFILE.traders, ...(saved?.traders ?? {}) },
    traderReputation: {
      ...DEFAULT_PROFILE.traderReputation,
      ...(saved?.traderReputation ?? {}),
    },
  };
}

function readGuestProfile(mode) {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY(mode)));
    return normalizeProfile(saved);
  } catch {
    return normalizeProfile(null);
  }
}

export default function Profile({ sessionUser, mode, setMode }) {
  const [profile, setProfile] = useState(() => readGuestProfile(mode));
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let alive = true;

    async function loadProfile() {
      setLoading(true);
      setMessage('');

      if (!sessionUser?.id || !supabase) {
        const saved = readGuestProfile(mode);
        if (alive) {
          setProfile(saved);
          setLoading(false);
        }
        return;
      }

      const { data, error } = await supabase
        .from('user_settings')
        .select('selected_mode, settings')
        .eq('user_id', sessionUser.id)
        .maybeSingle();

      if (!alive) return;

      if (error) {
        setMessage(`Не удалось загрузить профиль: ${error.message}`);
      } else {
        const settings = data?.settings ?? {};
        const saved = settings.playerProfiles?.[mode]
          ?? (data?.selected_mode === mode ? settings.playerProfile : null);

        setProfile(normalizeProfile(saved));
      }

      setLoading(false);
    }

    loadProfile();
    return () => { alive = false; };
  }, [sessionUser?.id, mode]);

  function updateProfile(field, value) {
    setProfile((current) => ({ ...current, [field]: value }));
    setMessage('');
  }

  function updateTrader(id, value) {
    setProfile((current) => ({
      ...current,
      traders: { ...current.traders, [id]: value === '' ? '' : Number(value) },
    }));
    setMessage('');
  }

  function updateTraderReputation(id, value) {
    setProfile((current) => ({
      ...current,
      traderReputation: {
        ...current.traderReputation,
        [id]: value,
      },
    }));
    setMessage('');
  }

  async function saveProfile() {
    setLoading(true);
    setMessage('');

    try {
      if (sessionUser?.id && supabase) {
        const { data: existing, error: readError } = await supabase
          .from('user_settings')
          .select('settings')
          .eq('user_id', sessionUser.id)
          .maybeSingle();

        if (readError) throw readError;

        const settings = existing?.settings ?? {};
        const playerProfiles = {
          ...(settings.playerProfiles ?? {}),
          [mode]: profile,
        };

        const { error } = await supabase.from('user_settings').upsert({
          user_id: sessionUser.id,
          selected_mode: mode,
          settings: {
            ...settings,
            playerProfiles,
          },
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' });

        if (error) throw error;
      } else {
        localStorage.setItem(PROFILE_KEY(mode), JSON.stringify(profile));
      }

      setMessage(`${mode.toUpperCase()}: профиль сохранён.`);
    } catch (error) {
      setMessage(`Ошибка сохранения: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="profile-page">
      <section className="page-heading">
        <div>
          <div className="eyebrow">TACTICAL LAB <span>/</span> ИГРОК</div>
          <h1>Профиль <em>игрока</em></h1>
          <p>Укажи свой прогресс, чтобы точнее рассчитывать доступность предметов и стоимость сборок.</p>
        </div>
      </section>

      <section className="profile-panel">
        <div className="profile-section-heading">
          <div>
            <span className="profile-kicker">01 / ИГРОВОЙ РЕЖИМ</span>
            <h2>Выбор версии игры</h2>
          </div>
        </div>
        <div className="profile-mode-switch">
          <button className={mode === 'pvp' ? 'active' : ''} onClick={() => setMode('pvp')}>PVP</button>
          <button className={mode === 'pve' ? 'active' : ''} onClick={() => setMode('pve')}>PVE</button>
        </div>
      </section>

      <section className="profile-panel">
        <div className="profile-section-heading">
          <div>
            <span className="profile-kicker">02 / ПЕРСОНАЖ</span>
            <h2>Уровень персонажа</h2>
          </div>
        </div>
        <label className="profile-field">
          <span>Текущий уровень</span>
          <input
            type="number"
            min="1"
            max="79"
            value={profile.playerLevel}
            placeholder="Например, 42"
            onChange={(event) => updateProfile('playerLevel', event.target.value)}
          />
        </label>
      </section>

      <section className="profile-panel">
        <div className="profile-section-heading">
          <div>
            <span className="profile-kicker">03 / ТОРГОВЦЫ</span>
            <h2>Уровни лояльности</h2>
          </div>
          <span className="profile-counter">{TRADERS.length} ТОРГОВЦЕВ</span>
        </div>

        <div className="profile-traders">
          {TRADERS.map((trader) => (
            <div className="profile-trader" key={trader.id}>
              <span className="profile-trader-name">{trader.name}</span>
              <div className="profile-trader-fields">
                <label>
                  <span>Уровень</span>
                  <select
                    value={profile.traders[trader.id]}
                    onChange={(event) => updateTrader(trader.id, event.target.value)}
                  >
                    <option value="">Не указан</option>
                    {Array.from({ length: trader.id === 'fence' ? 3 : 4 }, (_, index) => {
                      const level = trader.id === 'fence' ? index : index + 1;
                      return (
                        <option key={level} value={level}>
                          {trader.id === 'fence'
                            ? `Уровень ${level}`
                            : `Уровень ${['I', 'II', 'III', 'IV'][index]}`}
                        </option>
                      );
                    })}
                  </select>
                </label>
                <label>
                  <span>Репутация</span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Не указана"
                    value={profile.traderReputation[trader.id]}
                    onChange={(event) => updateTraderReputation(trader.id, event.target.value)}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
        <p className="profile-note">Указывай фактические уровни, открытые в игре. Доступность следующего уровня будет проверяться отдельно по требованиям персонажа и репутации.</p>
      </section>

      <div className="profile-save-row">
        <button className="profile-save" onClick={saveProfile} disabled={loading}>
          {loading ? 'СОХРАНЕНИЕ…' : 'СОХРАНИТЬ ПРОФИЛЬ'}
        </button>
        {message && <span className="profile-message">{message}</span>}
      </div>
      {!sessionUser && <p className="profile-note">Гостевые профили PvP и PvE хранятся отдельно в этом браузере. Войди в аккаунт, чтобы сохранять настройки в облаке.</p>}
    </div>
  );
}
