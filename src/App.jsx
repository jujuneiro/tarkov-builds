import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadWeapons, loadMods, loadPresets } from './api';
import { calcBuild } from './calc';
import {
  loadEconomyData,
  loadEconomyContext,
  calculateBuildEconomy,
  getItemEconomy,
  clearEconomyCache,
} from './economy';
import { generateBuild as generateSbeuBuild } from './buildGenerator.js';
import Quests from './Quests';
import AuthPanel from './AuthPanel';
import Profile from './Profile';
import packageJson from '../package.json';
import './App.css';

function ItemImage({ item, variant = 'icon', className = '' }) {
  const sources = variant === 'large'
    ? [
        item?.image512pxLink,
        item?.inspectImageLink,
        item?.baseImageLink,
        item?.imageLink,
        item?.imageLinkFallback,
        item?.gridImageLink,
        item?.gridImageLinkFallback,
        item?.iconLink,
        item?.iconLinkFallback,
        item?.image8xLink,
      ]
    : [
        item?.iconLink,
        item?.iconLinkFallback,
        item?.gridImageLink,
        item?.gridImageLinkFallback,
        item?.image512pxLink,
        item?.inspectImageLink,
        item?.image8xLink,
        item?.imageLink,
        item?.imageLinkFallback,
      ];
  const available = [...new Set(sources.filter((url) => typeof url === 'string' && url.trim()))];
  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => setSourceIndex(0), [item?.id]);

  if (!available.length || sourceIndex >= available.length) {
    return (
      <span className={`item-image-fallback ${className}`} aria-hidden="true">
        <svg viewBox="0 0 48 32" role="presentation">
          <path d="M5 18h8l5-5h12l4 4h8v5h-8l-4 4H18l-5-4H5z" />
          <path d="M20 13v-5h7v5M22 26v3m5-3v3" />
        </svg>
      </span>
    );
  }

  return (
    <span className={`item-image-frame ${className}`}>
      <img
        src={available[sourceIndex]}
        alt={item?.name || ''}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setSourceIndex((index) => index + 1)}
      />
    </span>
  );
}

const SLOT_NAMES = {
  mod_stock: 'Приклад', mod_barrel: 'Ствол', mod_handguard: 'Цевьё',
  mod_pistol_grip: 'Пистолетная рукоятка', mod_muzzle: 'Дульное устройство',
  mod_magazine: 'Магазин', mod_scope: 'Прицел', mod_reciever: 'Ствольная коробка',
  mod_receiver: 'Ствольная коробка', mod_gas_block: 'Газовый блок',
  mod_charge: 'Рукоятка затвора', mod_foregrip: 'Передняя рукоятка',
  mod_tactical: 'Тактическое устройство', mod_mount: 'Крепление',
  mod_sight_front: 'Мушка', mod_sight_rear: 'Целик', mod_bipod: 'Сошки',
  mod_flashlight: 'Фонарь', mod_launcher: 'Подствольный гранатомёт',
  mod_trigger: 'Спусковой крючок', mod_hammer: 'Ударник',
  mod_catch: 'Защёлка магазина', mod_stock_axis: 'Шарнир приклада',
  mod_equipment: 'Оборудование', mod_nvg: 'ПНВ',
};

function slotTitle(slot) {
  const raw = (slot.nameId || slot.name || '').replace(/_\d+$/, '');
  return SLOT_NAMES[raw] || slot.name || raw || 'Слот';
}

function modLabel(mod) {
  const props = mod.properties || {};
  const details = [];
  if (props.ergonomics) details.push(`эрг. ${props.ergonomics > 0 ? '+' : ''}${props.ergonomics}`);
  if (props.recoilModifier) {
    const recoil = Math.round(props.recoilModifier * 1000) / 10;
    details.push(`отдача ${recoil > 0 ? '+' : ''}${recoil}%`);
  }
  return details.length ? `${mod.name} · ${details.join(' · ')}` : mod.name;
}

function hasConflict(mod, others) {
  const conflicts = new Set((mod.conflictingItems || []).map((item) => item.id));
  return others.some((other) => other.id !== mod.id && (
    conflicts.has(other.id) || (other.conflictingItems || []).some((item) => item.id === mod.id)
  ));
}

function generateMetaBuild(weapon, modsById, mode, priority = 'recoil', budgetOptions = null) {
  const generated = {};
  const chosen = [];
  const budgetEnabled = Number.isFinite(budgetOptions?.budget);
  let remainingBudget = budgetEnabled ? budgetOptions.budget : Infinity;

  const getModPrice = (mod) => {
    if (!budgetEnabled || !budgetOptions?.economyData?.items) return null;
    const economy = getItemEconomy(mod.id, budgetOptions.economyData, budgetOptions.economyContext);
    if (!economy || economy.price === null || economy.status === 'unavailable') return null;
    return economy.price;
  };

  const getModText = (mod) =>
    `${mod.name || ''} ${mod.shortName || ''} ${mod.id || ''}`.toLowerCase();

  const isBipod = (mod) =>
    /bipod|bipod|сошк|сошка|сошки/.test(getModText(mod));

  const isFlashlight = (mod) =>
    /flashlight|weaponlight|tactical light|фонар|факел/.test(getModText(mod));

  const isOpticSlot = (slot) => {
    const name = `${slot.nameId || ''} ${slot.name || ''}`.toLowerCase();
    return /scope|sight|optic|прицел|целик|мушка/.test(name);
  };
  const scoreMeta = (mod) => {
    const props = mod.properties || {};
    const recoil = props.recoilModifier || 0;
    const ergo = props.ergonomics || 0;

    if (priority === 'recoil') {
      return -recoil * 10000 + ergo;
    }

    if (priority === 'ergo') {
      return ergo * 1000 - recoil;
    }

    return ergo * 2 - recoil * 800;
  };

  const getMetaPotential = (mod, others = [], depth = 0) => {
    const ownScore = scoreMeta(mod);
    if (depth >= 4) return ownScore;

    const potentialChosen = [...others, mod];
    let totalScore = ownScore;

    for (const nestedSlot of mod.properties?.slots || []) {
      if (priority === 'recoil' && isOpticSlot(nestedSlot)) continue;
      let bestNestedMod = null;
      let bestNestedScore = 0;

      const flashlightAlreadyInstalled = potentialChosen.some(isFlashlight);

      for (const allowed of nestedSlot.filters?.allowedItems || []) {
        const candidate = modsById.get(allowed.id);

        if (!candidate || isBipod(candidate)) continue;
        if (flashlightAlreadyInstalled && isFlashlight(candidate)) continue;
        if (hasConflict(candidate, potentialChosen)) continue;

        const candidateScore = getMetaPotential(
          candidate,
          potentialChosen,
          depth + 1
        );

        if (candidateScore > bestNestedScore) {
          bestNestedScore = candidateScore;
          bestNestedMod = candidate;
        }
      }

      if (bestNestedMod) {
        totalScore += bestNestedScore;
        potentialChosen.push(bestNestedMod);
      }
    }

    return totalScore;
  };
  const walk = (owner, path = '', depth = 0) => {
    if (depth > 8) return;

    const slots = [...(owner.properties?.slots || [])];
    if (mode === 'meta' && priority === 'recoil') {
      const filteredSlots = slots.filter((slot) => !isOpticSlot(slot));
      slots.splice(0, slots.length, ...filteredSlots);
    }

    if (mode === 'meta' && priority === 'recoil') {
      const slotPriority = (slot) => {
        const name = (slot.nameId || slot.name || '').toLowerCase();
        if (name.includes('handguard') || name.includes('foregrip')) return 0;
        if (name.includes('launcher')) return 100;
        return 10;
      };

      slots.sort((a, b) => slotPriority(a) - slotPriority(b));
    }

    for (const slot of slots) {
      const key = `${path}/${slot.nameId || slot.id}`;

      let candidates = (slot.filters?.allowedItems || [])
        .map((item) => modsById.get(item.id))
        .filter(Boolean)
        .filter((mod) => !hasConflict(mod, chosen));

      if (mode === 'meta') {
        // Не устанавливаем сошки автоматически.
        candidates = candidates.filter((mod) => !isBipod(mod));

        // На всю сборку допускается только один фонарь.
        const flashlightAlreadyInstalled = chosen.some(isFlashlight);

        if (flashlightAlreadyInstalled) {
          candidates = candidates.filter((mod) => !isFlashlight(mod));
        }
      }

      if (budgetEnabled) {
        candidates = candidates.filter((mod) => {
          const price = getModPrice(mod);
          return price !== null && price <= remainingBudget;
        });
      }

      if (!candidates.length) continue;

      let selectedMod = null;

      if (mode === 'meta') {
        const scoredCandidates = candidates
          .map((mod) => ({ mod, score: getMetaPotential(mod, chosen) }))
          .sort((a, b) => b.score - a.score);

        const bestCandidate = scoredCandidates[0];

        // Учитываем пользу модулей, которые открываются через крепление.
        if (bestCandidate && bestCandidate.score > 0) {
          selectedMod = bestCandidate.mod;
        }
      } else {
        const slotKey = (slot.nameId || slot.name || '').toLowerCase();
        const skipChance =
          slotKey.includes('stock') || slotKey.includes('при') ? 0.72 : 0.28;

        if (Math.random() >= skipChance) {
          selectedMod = candidates[Math.floor(Math.random() * candidates.length)];
        }
      }

      if (!selectedMod) continue;

      if (budgetEnabled) {
        const selectedPrice = getModPrice(selectedMod);
        if (selectedPrice === null || selectedPrice > remainingBudget) continue;
        remainingBudget -= selectedPrice;
      }

      generated[key] = selectedMod.id;
      chosen.push(selectedMod);

      walk(selectedMod, key, depth + 1);
    }
  };

  walk(weapon);
  return generated;
}

function Metric({ label, value, unit = '', icon, tone = '' }) {
  return (
    <div className={`metric-card ${tone}`}>
      <div className="metric-top"><span className="metric-icon">{icon}</span><span>{label}</span></div>
      <div className="metric-value">{value ?? '—'}<small>{unit}</small></div>
    </div>
  );
}

function SlotList({ owner, path, ctx }) {
  const { modsById, installed, installedMods, setMod, openSlot, setOpenSlot } = ctx;
  const [filter, setFilter] = useState('');
  const slots = owner.properties?.slots || [];

  if (!slots.length) return null;

  return (
    <div className={`slot-list ${path ? 'slot-list-nested' : ''}`}>
      {slots.map((slot) => {
        const key = `${path}/${slot.nameId || slot.id}`;
        const currentId = installed[key] || '';
        const current = currentId ? modsById.get(currentId) : null;
        const otherMods = installedMods.filter((mod) => mod.id !== currentId);
        const options = (slot.filters?.allowedItems || [])
          .map((item) => modsById.get(item.id))
          .filter(Boolean)
          .filter((mod) => mod.id === currentId || !hasConflict(mod, otherMods))
          .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
        const isOpen = openSlot === key;
        const query = filter.trim().toLocaleLowerCase('ru');
        const visibleOptions = query
          ? options.filter((mod) => `${mod.name} ${mod.shortName || ''}`.toLocaleLowerCase('ru').includes(query))
          : options;

        if (!options.length && !current) return null;

        return (
          <div className={`slot-item ${isOpen ? 'slot-item-open' : ''}`} key={key}>
            <div className="slot-heading">
              <span className="slot-dot" />
              <span>{slotTitle(slot)}</span>
              {current && <span className="slot-installed">УСТАНОВЛЕНО</span>}
            </div>
            <button
              type="button"
              className={`mod-picker-trigger ${current ? 'has-mod' : ''}`}
              onClick={() => {
                setOpenSlot(isOpen ? '' : key);
                setFilter('');
              }}
              aria-expanded={isOpen}
            >
              {current ? <ItemImage item={current} /> : <span className="mod-picker-empty-icon">＋</span>}
              <span className="mod-picker-label">
                <strong>{current?.name || 'Выбрать модуль'}</strong>
                <small>{current ? (modLabel(current) === current.name ? 'Установлен' : modLabel(current).replace(`${current.name} · `, '')) : `${options.length} доступно`}</small>
              </span>
              <span className="mod-picker-chevron">{isOpen ? '−' : '+'}</span>
            </button>
            {isOpen && (
              <div className="mod-options-panel">
                <label className="mod-search">
                  <span>⌕</span>
                  <input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Найти модуль…" autoFocus />
                </label>
                {current && (
                  <button type="button" className="mod-option mod-option-remove" onClick={() => { setMod(key, ''); setOpenSlot(''); }}>
                    <span className="mod-option-remove-icon">×</span>
                    <span className="mod-option-copy"><strong>Снять модуль</strong><small>Оставить слот пустым</small></span>
                  </button>
                )}
                <div className="mod-options-list">
                  {visibleOptions.map((mod) => (
                    <button
                      type="button"
                      key={mod.id}
                      className={`mod-option ${mod.id === currentId ? 'selected' : ''}`}
                      onClick={() => { setMod(key, mod.id); setOpenSlot(''); }}
                    >
                      <ItemImage item={mod} />
                      <span className="mod-option-copy"><strong>{mod.name}</strong><small>{modLabel(mod) === mod.name ? 'Совместимый модуль' : modLabel(mod).replace(`${mod.name} · `, '')}</small></span>
                      {mod.id === currentId && <span className="mod-option-check">✓</span>}
                    </button>
                  ))}
                  {!visibleOptions.length && <div className="mod-options-empty">Подходящие модули не найдены.</div>}
                </div>
              </div>
            )}
            {current && <SlotList owner={current} path={key} ctx={ctx} />}
          </div>
        );
      })}
    </div>
  );
}

export default function App() {
  const [activePage, setActivePage] = useState('builder');
  const [gameMode, setGameMode] = useState('pvp');
  const [sessionUser, setSessionUser] = useState(null);
  const handleSessionChange = useCallback((user) => {
    setSessionUser(user);
  }, []);
  const [weapons, setWeapons] = useState([]);
  const [mods, setMods] = useState([]);
  const [presets, setPresets] = useState([]);
  const [selected, setSelected] = useState('');
  const [installed, setInstalled] = useState({});
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [generatorNotice, setGeneratorNotice] = useState('');
  const [metaMode, setMetaMode] = useState('recoil');
  const [metaBudgetMode, setMetaBudgetMode] = useState('none');
  const [metaBudget, setMetaBudget] = useState('');
  const [sbeuMode, setSbeuMode] = useState('random');
  const [openSlot, setOpenSlot] = useState('');
  const [economyData, setEconomyData] = useState(null);
  const [economyStatus, setEconomyStatus] = useState('loading');
  const [economyContext, setEconomyContext] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([loadWeapons(), loadMods(), loadPresets()])
      .then(([weaponData, modData, presetData]) => {
        if (!active) return;
        setWeapons([...weaponData].sort((a, b) => a.name.localeCompare(b.name, 'ru')));
        setMods(modData);
        setPresets(presetData);
        setStatus('ready');
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || 'Не удалось загрузить базу предметов');
        setStatus('error');
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;

    setEconomyStatus('loading');
    setEconomyData(null);

    loadEconomyData(gameMode)
      .then((data) => {
        if (!active) return;
        setEconomyData(data);
        setEconomyStatus('ready');
      })
      .catch((err) => {
        if (!active) return;
        console.error('Ошибка загрузки экономики:', err);
        setEconomyStatus('error');
      });

    return () => {
      active = false;
    };
  }, [gameMode]);

  useEffect(() => {
    let active = true;

    setEconomyContext(null);

    loadEconomyContext(gameMode, sessionUser)
      .then((context) => {
        if (active) setEconomyContext(context);
      })
      .catch((err) => {
        if (!active) return;
        console.error('Ошибка загрузки профиля экономики:', err);
        setEconomyContext({
          profile: { status: 'error', error: err.message },
          quests: { status: 'error', error: err.message },
        });
      });

    return () => {
      active = false;
    };
  }, [gameMode, sessionUser?.id, activePage]);
  const modsById = useMemo(() => new Map(mods.map((mod) => [mod.id, mod])), [mods]);
  const installedMods = useMemo(
    () => Object.values(installed).map((id) => modsById.get(id)).filter(Boolean),
    [installed, modsById],
  );
  const visibleWeapons = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('ru');
    if (!query) return weapons;
    return weapons.filter((weapon) => `${weapon.name} ${weapon.shortName || ''}`.toLocaleLowerCase('ru').includes(query));
  }, [weapons, search]);
  const weapon = selected ? weapons.find((item) => item.id === selected) : null;
  const presetsById = useMemo(
    () => new Map(presets.map((preset) => [preset.id, preset])),
    [presets],
  );
  const weaponPreset = weapon?.properties?.defaultPreset
    ? presetsById.get(weapon.properties.defaultPreset)
    : null;
  const stats = weapon ? calcBuild(weapon, installedMods) : null;
  const buildEconomy = useMemo(
    () => calculateBuildEconomy(weapon, installedMods, economyData, economyContext),
    [weapon, installedMods, economyData, economyContext],
  );

  const setMod = (key, id) => setInstalled((previous) => {
    const next = {};
    for (const [existingKey, value] of Object.entries(previous)) {
      if (existingKey !== key && !existingKey.startsWith(`${key}/`)) next[existingKey] = value;
    }
    if (id) next[key] = id;
    return next;
  });

  const resetBuild = () => {
    setInstalled({});
    setOpenSlot('');
  };
  const chooseWeapon = (id) => {
    setSelected(id);
    setInstalled({});
    setOpenSlot('');
  };

  const runMetaGenerator = () => {
    if (!weapon) return;

    const budgetEnabled = metaBudgetMode === 'budget';
    const budget = Number(metaBudget);

    if (budgetEnabled && (!Number.isFinite(budget) || budget <= 0)) {
      setGeneratorNotice('Укажи корректный бюджет обвеса в рублях.');
      return;
    }

    if (budgetEnabled && economyStatus !== 'ready') {
      setGeneratorNotice(economyStatus === 'error' ? 'Не удалось загрузить цены. Попробуй обновить данные экономики.' : 'Подожди загрузки цен для бюджетного подбора.');
      return;
    }

    const options = budgetEnabled
      ? { budget, economyData, economyContext }
      : null;
    const next = generateMetaBuild(weapon, modsById, 'meta', metaMode, options);

    const spent = budgetEnabled
      ? Object.values(next).reduce((sum, id) => {
          const itemEconomy = getItemEconomy(id, economyData, economyContext);
          return sum + (itemEconomy?.price ?? 0);
        }, 0)
      : 0;

    setInstalled(next);
    setOpenSlot('');

    const labels = {
      recoil: 'минимальную отдачу',
      balance: 'баланс характеристик',
      ergo: 'максимальную эргономику',
    };

    if (budgetEnabled && !Object.keys(next).length) {
      setGeneratorNotice('Не удалось подобрать модули с известными ценами в пределах указанного бюджета.');
      return;
    }

    const budgetText = budgetEnabled
      ? ` Обвес: ${spent.toLocaleString('ru-RU')} ₽ из ${budget.toLocaleString('ru-RU')} ₽.`
      : '';
    setGeneratorNotice(`Мета-сборка готова: ${Object.keys(next).length} модулей.${budgetText} Приоритет: ${labels[metaMode]}.`);
  };

  const runSbeuGenerator = () => {
    if (!weapons.length) return;

    const candidates = sbeuMode === 'selected'
      ? (weapon ? [weapon] : [])
      : [...weapons]
          .filter((item) =>
            item.properties?.caliber !== 'Caliber26x75' &&
            (item.properties?.slots?.length || 0) > 0
          )
          .sort(() => Math.random() - 0.5);

    if (!candidates.length) {
      setGeneratorNotice(sbeuMode === 'selected'
        ? 'Сначала выбери оружие в левом списке.'
        : 'Нет подходящего оружия для генерации.');
      return;
    }

    for (const candidate of candidates) {
      const result = generateSbeuBuild(candidate, modsById);
      if (!result.success) continue;

      setSelected(candidate.id);
      setInstalled(result.installed);
      setOpenSlot('');
      setGeneratorNotice(`СБЭУ выдала ${candidate.name}: ${Object.keys(result.installed).length} модулей. Сборка прошла проверку совместимости.`);
      return;
    }

    setGeneratorNotice('Не удалось создать пригодную сборку для выбранного оружия.');
  };


  const copyBuild = async () => {
    if (!weapon || !stats) return;
    const lines = [
      `Сборка: ${weapon.name}`,
      `Калибр: ${(weapon.properties?.caliber || '—').replace('Caliber', '')}`,
      `Вертикальная отдача: ${stats.recoilVertical}`,
      `Горизонтальная отдача: ${stats.recoilHorizontal}`,
      `Эргономика: ${stats.ergonomics}`,
      `Вес: ${stats.weight} кг`,
      'Модули:',
      ...installedMods.map((mod) => `- ${mod.name}`),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  if (status === 'loading') {
    return <main className="state-screen"><div className="loading-mark">TL</div><div className="state-title">Загружаем арсенал</div><p>Подготавливаем базу оружия и модулей…</p><div className="loading-line"><span /></div></main>;
  }

  if (status === 'error') {
    return <main className="state-screen"><div className="state-icon error-icon">!</div><div className="state-title">Не удалось загрузить данные</div><p className="state-error">{error}</p><p>Проверь, что файлы weapons.json и mods.json находятся в public/data.</p><button className="button button-primary" onClick={() => window.location.reload()}>Повторить загрузку</button></main>;
  }

  const ctx = { modsById, installed, installedMods, setMod, openSlot, setOpenSlot };
  const caliber = (weapon?.properties?.caliber || '').replace('Caliber', '') || '—';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-lockup">
          <div className="brand-mark">TL<span>•</span></div>
          <div><div className="brand-name">TACTICAL <b>LAB</b></div><div className="brand-caption">ESCAPE FROM TARKOV · BUILD WORKBENCH</div></div>
        </div>
        <nav className="main-navigation">
          <button className={activePage === 'builder' ? 'active' : ''} onClick={() => setActivePage('builder')}>КОНСТРУКТОР</button>
            <button className={activePage === 'quests' ? 'active' : ''} onClick={() => setActivePage('quests')}>КВЕСТЫ</button>
            <button className={activePage === 'profile' ? 'active' : ''} onClick={() => setActivePage('profile')}>ПРОФИЛЬ</button>

        </nav>
        <div className="topbar-right"><span className="online-dot" /> <span>БАЗА ДАННЫХ АКТИВНА</span><span className="topbar-divider" /><AuthPanel onSessionChange={handleSessionChange} onOpenProfile={() => setActivePage('profile')} /><span className="version-label">TACTICAL LAB</span></div>
      </header>

      <main className="workspace">
        {activePage === 'builder' ? (
          <>
        <section className="page-heading">
          <div><div className="eyebrow">ОРУЖЕЙНАЯ МАСТЕРСКАЯ <span> / </span> КОНФИГУРАТОР</div><h1>Конструктор <em>сборок</em></h1><p>Подбери оружие, установи обвес и контролируй характеристики в реальном времени.</p></div>
          <div className="database-counts"><div><strong>{weapons.length}</strong><span>ЕДИНИЦ ОРУЖИЯ</span></div><div><strong>{mods.length}</strong><span>МОДУЛЕЙ В БАЗЕ</span></div></div>
        </section>

        <section className="generator-bar" aria-label="Генераторы сборок">
          <div className="generator-intro"><span className="generator-overline">АВТОМАТИЧЕСКАЯ СБОРКА</span><strong>Генераторы</strong><small>Подбери идеальную конфигурацию или доверься хаосу.</small></div>
          <div className="generator-actions">
  <div className="generator-meta-group">
    <button
      type="button"
      className="generator-button generator-meta"
      onClick={runMetaGenerator}
      disabled={!weapon}
      title={!weapon ? 'Сначала выбери оружие' : 'Создать мета-сборку'}
    >
      <span className="generator-icon">⌁</span>
      <span>
        <b>МЕТА-ГЕНЕРАТОР</b>
        <small>Подбор оптимального обвеса</small>
      </span>
      <i>↗</i>
    </button>

    <div className="generator-mode-area">
      <span className="generator-mode-caption">РЕЖИМ СБОРКИ</span>
      <div className="generator-mode-switch" role="group" aria-label="Бюджет мета-сборки">
        {[
          { value: 'none', label: 'Без бюджета' },
          { value: 'budget', label: 'По бюджету' },
        ].map((option) => (
          <button
            key={option.value}
            type="button"
            className={`generator-mode-option ${metaBudgetMode === option.value ? 'active' : ''}`}
            onClick={() => setMetaBudgetMode(option.value)}
            aria-pressed={metaBudgetMode === option.value}
          >
            {option.label}
          </button>
        ))}
      </div>
      {metaBudgetMode === 'budget' && (
        <label className="meta-budget-field">
          <span className="generator-mode-caption">БЮДЖЕТ ОБВЕСА, ₽</span>
          <input
            type="number"
            min="1"
            step="1000"
            value={metaBudget}
            onChange={(event) => setMetaBudget(event.target.value)}
            placeholder="Например, 150000"
          />
        </label>
      )}

      <span className="generator-mode-caption">ПРИОРИТЕТ МЕТА-СБОРКИ</span>
      <div className="generator-mode-switch" role="group" aria-label="Приоритет мета-сборки">
        {[
          { value: 'recoil', label: 'Отдача' },
          { value: 'balance', label: 'Баланс' },
          { value: 'ergo', label: 'Эргономика' },
        ].map((option) => (
          <button
            key={option.value}
            type="button"
            className={`generator-mode-option ${metaMode === option.value ? 'active' : ''}`}
            onClick={() => setMetaMode(option.value)}
            aria-pressed={metaMode === option.value}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  </div>

  <div className="generator-sbeu-group">
<button
    type="button"
    className="generator-button generator-sbeu"
    onClick={runSbeuGenerator}
  >
    <span className="generator-icon">⚄</span>
    <span>
      <b>СБЕУ-ГЕНЕРАТОР</b>
      <small>Случайное оружие и рандомный обвес</small>
    </span>
    <i>↗</i>
  </button>
  <div className="generator-mode-area generator-sbeu-mode">
    <span className="generator-mode-caption">РЕЖИМ ВЫБОРА ОРУЖИЯ</span>
    <div className="generator-mode-switch" role="group" aria-label="Режим выбора оружия СБЭУ">
      {[
        { value: 'random', label: 'Случайное' },
        { value: 'selected', label: 'Выбранное' },
      ].map((option) => (
        <button
          key={option.value}
          type="button"
          className={`generator-mode-option ${sbeuMode === option.value ? 'active' : ''}`}
          onClick={() => setSbeuMode(option.value)}
          aria-pressed={sbeuMode === option.value}
        >
          {option.label}
        </button>
      ))}
    </div>
  </div>
</div>
</div>
          {generatorNotice && <div className="generator-notice">{generatorNotice}</div>}
        </section>

        <div className="builder-grid">
          <aside className="panel weapon-panel">
            <div className="panel-heading"><div><span className="section-index">01</span><h2>Выбор оружия</h2></div><span className="panel-kicker">АРСЕНАЛ</span></div>
            <label className="search-box"><span className="search-icon">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск оружия…" /><kbd>⌕</kbd></label>
            <div className="weapon-list-label"><span>ДОСТУПНОЕ ОРУЖИЕ</span><span>{visibleWeapons.length} / {weapons.length}</span></div>
            <div className="weapon-list">
              {visibleWeapons.map((item, index) => (
                <button key={item.id} className={`weapon-row ${selected === item.id ? 'active' : ''}`} onClick={() => chooseWeapon(item.id)}>
                  <ItemImage item={presetsById.get(item.properties?.defaultPreset) || item} />
                  <span className="weapon-row-copy"><strong>{item.name}</strong><small>{item.shortName || 'Оружие'}</small></span>
                  <span className="weapon-arrow">›</span>
                </button>
              ))}
              {!visibleWeapons.length && <div className="empty-list">Ничего не найдено. Попробуй изменить запрос.</div>}
            </div>
            <div className="panel-footnote"><span className="footnote-mark">i</span> Выбор другого оружия сбрасывает текущую конфигурацию.</div>
          </aside>

          <section className="panel build-panel">
            <div className="panel-heading"><div><span className="section-index">02</span><h2>Конфигурация</h2></div><span className="panel-kicker">MODIFICATION</span></div>
            {weapon ? (
              <>
                <div className="weapon-identity"><ItemImage item={weaponPreset || weapon} variant="large" className="weapon-hero-image" /><div className="weapon-identity-copy"><span>ВЫБРАННАЯ ПЛАТФОРМА</span><h3>{weapon.name}</h3><p>{weapon.shortName || 'Оружейная платформа'} <i>•</i> {caliber}</p></div><span className="selected-tag">ВЫБРАНО</span></div>
                <div className="slots-toolbar"><span>УСТАНОВКА МОДУЛЕЙ</span><span>{installedMods.length} УСТАНОВЛЕНО</span></div>
                <div className="slots-scroll"><SlotList owner={weapon} path="" ctx={ctx} /></div>
                <div className="build-actions"><span className="build-hint">Изменения характеристик применяются автоматически.</span><button className="button button-ghost" onClick={resetBuild} disabled={!installedMods.length}>↺ Сбросить сборку</button></div>
              </>
            ) : (
              <div className="empty-builder"><div className="empty-crosshair">⌖</div><h3>Выбери оружие</h3><p>Выбери платформу в списке слева, чтобы открыть доступные слоты и начать сборку.</p><span>ОЖИДАНИЕ ВЫБОРА ПЛАТФОРМЫ</span></div>
            )}
          </section>

          <aside className="panel stats-panel">
            <div className="panel-heading"><div><span className="section-index">03</span><h2>Характеристики</h2></div><span className="live-tag"><i /> LIVE</span></div>
            {weapon && stats ? (
              <>
                <div className="stats-context"><span>ТЕКУЩАЯ СБОРКА</span><strong>{weapon.shortName || weapon.name}</strong></div>
                <div className="metrics-grid">
                  <Metric label="ВЕРТИКАЛЬНАЯ ОТДАЧА" value={stats.recoilVertical} icon="↕" tone="metric-recoil" />
                  <Metric label="ГОРИЗОНТАЛЬНАЯ ОТДАЧА" value={stats.recoilHorizontal} icon="↔" tone="metric-recoil" />
                  <Metric label="ЭРГОНОМИКА" value={stats.ergonomics} icon="⌁" />
                  <Metric label="МАССА" value={stats.weight} unit="кг" icon="◈" />
                </div>
                <section className="economy-section">
                  <div className="economy-heading">
                    <span>ЭКОНОМИКА СБОРКИ</span>
                    <span>{economyStatus === 'ready' ? 'TARKOV.DEV' : economyStatus === 'loading' ? 'ЗАГРУЗКА' : 'НЕДОСТУПНО'}</span>
                  </div>
                  {economyStatus === 'loading' ? (
                    <div className="economy-message">Загрузка цен и предложений торговцев...</div>
                  ) : economyStatus === 'error' ? (
                    <div className="economy-message">Не удалось загрузить экономические данные. Конструктор продолжает работать.</div>
                  ) : (
                    <>
                      <div className="economy-totals">
                        <div><span>ОРУЖИЕ</span><strong>{buildEconomy.weaponPrice !== null ? `${buildEconomy.weaponPrice.toLocaleString('ru-RU')} ₽` : 'Нет данных'}</strong></div>
                        <div><span>ОБВЕС</span><strong>{buildEconomy.modsTotal !== null ? `${buildEconomy.modsTotal.toLocaleString('ru-RU')} ₽` : 'Неполные данные'}</strong></div>
                        <div className="economy-grand-total"><span>ВСЯ СБОРКА</span><strong>{buildEconomy.total !== null ? `${buildEconomy.total.toLocaleString('ru-RU')} ₽` : 'Не рассчитано'}</strong></div>
                      </div>
                      <div className="economy-items">
                        {[...(buildEconomy.weapon ? [buildEconomy.weapon] : []), ...buildEconomy.mods].map((item, index) => (
                          <div className="economy-item" key={`${item.id}-${index}`}>
                            <span>{item.name}</span>
                            <strong>{item.price !== null ? `${item.price.toLocaleString('ru-RU')} ₽` : 'Нет цены'}</strong>
                            <small>{item.source === 'flea' ? 'Барахолка' : item.source === 'trader' ? `Торговец: ${item.trader || 'неизвестен'}` : 'Источник неизвестен'} · {item.status === 'available' ? 'Доступно' : item.status === 'unavailable' ? 'Недоступно' : 'Проверить профиль'}</small>
                          </div>
                        ))}
                      </div>
                      <div className="economy-note">Доступность зависит от уровня персонажа, торговцев, репутации и выполненных квестов.</div>
                    </>
                  )}
                </section>
                <div className="installed-section"><div className="installed-heading"><span>УСТАНОВЛЕННЫЕ МОДУЛИ</span><span>{installedMods.length}</span></div>
                  {installedMods.length ? <ul className="installed-list">{installedMods.map((mod) => <li key={mod.id}><ItemImage item={mod} /><span className="installed-check">✓</span><span>{mod.name}</span></li>)}</ul> : <div className="no-mods">Пока нет установленных модулей</div>}
                </div>
                <button className="button button-primary copy-button" onClick={copyBuild}>{copied ? '✓ Сборка скопирована' : '▣ Скопировать сборку'}</button>
                <div className="stats-footnote">Показатели пересчитываются при каждом изменении комплектации.</div>
              </>
            ) : (
              <div className="stats-empty"><span>◌</span><p>Характеристики появятся после выбора оружия.</p></div>
            )}
          </aside>
        </div>
        <footer className="app-footer"><span>TACTICAL LAB <b>•</b> v{packageJson.version} <b>•</b> НЕОФИЦИАЛЬНЫЙ ИНСТРУМЕНТ ДЛЯ ESCAPE FROM TARKOV</span><span>ДАННЫЕ: TARKOV.DEV</span></footer>
          </>
        ) : activePage === 'quests' ? <Quests mode={gameMode} setMode={setGameMode} sessionUser={sessionUser} /> : activePage === 'profile' ? <Profile mode={gameMode} setMode={setGameMode} sessionUser={sessionUser} /> : null}</main>
    </div>
  );
}
