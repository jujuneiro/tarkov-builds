import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { loadWeapons, loadMods, loadPresets } from './api';
import { calcBuild } from './calc';
import {
  calculateBuildEconomy,
  getItemEconomy,
} from './economy';
import { generateBuild as generateSbeuBuild } from './buildGenerator.js';
import { generateMetaBuild } from './metaGenerator.js';
import PageBoundary from './PageBoundary.jsx';
import AuthPanel from './AuthPanel';
import packageJson from '../package.json';
import { ItemImage, Metric, SlotList } from './BuilderParts';
import { replaceSlot, validateBuild } from './buildValidator.js';
import { useEconomy } from './useEconomy';
import BuildLibrary from './BuildLibrary.jsx';
import { libraryKey, readBuildHash } from './buildLibrary.js';
import { personalBuild } from './personalBuild.js';
import ShoppingList from './ShoppingList.jsx';
import './App.css';

const Quests = lazy(() => import('./Quests.jsx'));
const Profile = lazy(() => import('./Profile.jsx'));
const Atlas = lazy(() => import('./maps/Atlas.jsx'));
const mapRoute = () => window.location.hash.startsWith('#map=') ? window.location.hash : '';
const modeFromRoute = hash => new URLSearchParams(hash.slice(1)).get('mode') === 'pve' ? 'pve' : 'pvp';

export default function App() {
  const [route,setRoute] = useState(mapRoute);
  const [activePage, setActivePage] = useState(route ? 'maps' : 'builder');
  const [gameMode, setGameMode] = useState(() => modeFromRoute(route));
  useEffect(() => {
    function jump() {
      const hash=mapRoute();
      if(!hash){
        if(location.hash.startsWith('#build='))setActivePage('builder');
        return;
      }
      setRoute(hash);
      setGameMode(modeFromRoute(hash));
      setActivePage('maps');
    }
    window.addEventListener('hashchange',jump);
    return () => window.removeEventListener('hashchange',jump);
  },[]);
  useEffect(() => {
    if(activePage!=='maps'){
      if(mapRoute())history.replaceState(history.state,'',location.pathname+location.search);
    }
  },[activePage]);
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
  const { economyData, economyStatus, economyContext, retryMarket } = useEconomy(gameMode, sessionUser?.id, activePage);

  useEffect(() => {
    if (activePage !== 'builder' || status !== 'loading') return;
    let active = true;
    Promise.all([loadWeapons(), loadMods(), loadPresets().catch(() => [])])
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
  }, [activePage, status]);

  const modsById = useMemo(() => new Map(mods.map((mod) => [mod.id, mod])), [mods]);
  const openSnapshot = useCallback((snapshot) => {
    setActivePage('builder');
    setSelected(snapshot.weaponId);
    setInstalled(snapshot.installed);
    setOpenSlot('');
    setSearch('');
    setGeneratorNotice('');
  }, []);

  useEffect(() => {
    if (status !== 'ready') return;
    function openLink() {
      const snapshot = readBuildHash(window.location.hash, weapons, modsById);
      if (snapshot === undefined) return;
      if (snapshot) openSnapshot(snapshot);
      else setGeneratorNotice('Ссылка повреждена или сборка несовместима с базой.');
    }
    window.addEventListener('hashchange', openLink);
    openLink();
    return () => window.removeEventListener('hashchange', openLink);
  }, [status, weapons, modsById, openSnapshot]);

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
  const stats = useMemo(() => weapon ? calcBuild(weapon, installedMods) : null, [weapon, installedMods]);
  const buildEconomy = useMemo(
    () => calculateBuildEconomy(weapon, installedMods, economyData, economyContext),
    [weapon, installedMods, economyData, economyContext],
  );

  const validation = useMemo(() => weapon && validateBuild(weapon, installed, modsById),
    [weapon, installed, modsById]);

  const setMod = (key, id) => {
    const next = replaceSlot(installed, key, id);
    const check = validateBuild(weapon, next, modsById);
    if (!check.compatible) {
      setGeneratorNotice(check.compatibilityErrors[0]);
      return;
    }
    setGeneratorNotice('');
    setInstalled(next);
  };

  const resetBuild = () => {
    setGeneratorNotice('');
    setInstalled({});
    setOpenSlot('');
  };
  const chooseWeapon = (id) => {
    setGeneratorNotice('');
    setSelected(id);
    setInstalled({});
    setOpenSlot('');
  };

  const runMetaGenerator = () => {
    if (!weapon) return;

    const budgetEnabled = metaBudgetMode !== 'none';
    const budget = Number(metaBudget);

    if (budgetEnabled && (!Number.isFinite(budget) || budget <= 0)) {
      setGeneratorNotice('Укажи положительный бюджет в рублях.');
      return;
    }

    if (budgetEnabled && economyStatus !== 'ready') {
      setGeneratorNotice(economyStatus === 'error' ? 'Не удалось загрузить цены. Попробуй обновить данные экономики.' : 'Подожди загрузки цен для бюджетного подбора.');
      return;
    }

    if (budgetEnabled && !economyContext) {
      setGeneratorNotice('Подожди загрузки профиля и прогресса квестов.');
      return;
    }

    if (metaBudgetMode === 'personal') {
      const picked = personalBuild(weapon, modsById, {
        mode: gameMode, budget, priority: metaMode, data: economyData, context: economyContext,
      });
      if (!picked.success) return setGeneratorNotice(picked.message);
      setInstalled(picked.installed);
      setOpenSlot('');
      setGeneratorNotice('Комплект ' + gameMode.toUpperCase() + ' · ' +
        picked.list.total.toLocaleString('ru-RU') + ' ₽ из ' + budget.toLocaleString('ru-RU') +
        ' ₽ с оружием. Список покупок в характеристиках.');
      return;
    }

    const result = generateMetaBuild(weapon, modsById, {
      priority: metaMode,
      budget: budgetEnabled ? budget : null,
      getEconomy: (id) => getItemEconomy(id, economyData, economyContext),
    });

    if (!result.success) {
      const required = result.reason === 'required';
      if (budgetEnabled) {
        setGeneratorNotice(required
          ? 'Не удалось подобрать обязательную рукоятку. Проверь бюджет и доступность модулей в профиле.'
          : 'Нет подходящего обвеса с подтверждённой ценой и доступностью. Проверь бюджет и профиль.');
      } else {
        setGeneratorNotice(required
          ? 'Не удалось подобрать совместимую обязательную рукоятку.'
          : 'Не удалось подобрать совместимый обвес для этого оружия.');
      }
      return;
    }

    setInstalled(result.installed);
    setOpenSlot('');
    const labels = {
      recoil: 'минимальная отдача',
      balance: 'баланс характеристик',
      ergo: 'максимальная эргономика',
    };
    const budgetText = budgetEnabled
      ? ` Обвес: ${result.spent.toLocaleString('ru-RU')} ₽ из ${budget.toLocaleString('ru-RU')} ₽.`
      : '';
    const notice = result.improved
      ? `Мета-сборка готова. Установлено модулей — ${Object.keys(result.installed).length}. Цель — ${labels[metaMode]}.`
      : 'Подобран совместимый обвес. Улучшить характеристики по выбранному приоритету не удалось.';
    setGeneratorNotice(notice + budgetText + (budgetEnabled && economyData?.offline ? ' Расчёт по локальным ценам. Уточни наличие в игре.' : ''));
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

  const ctx = { modsById, installed, weapon, setMod, openSlot, setOpenSlot };
  const playerKey = (sessionUser?.id ?? 'guest') + ':' + gameMode;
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
            <button className={activePage === 'maps' ? 'active' : ''} onClick={() => { if(activePage !== 'maps') { setRoute(''); setActivePage('maps'); } }}>КАРТЫ</button>
            <button className={activePage === 'profile' ? 'active' : ''} onClick={() => setActivePage('profile')}>ПРОФИЛЬ</button>

        </nav>
        <div className="topbar-right"><span className="online-dot" /> <span>{activePage === 'builder' && status !== 'ready' ? (status === 'loading' ? 'ЗАГРУЗКА' : 'ОШИБКА ДАННЫХ') : 'TACTICAL LAB'}</span><span className="topbar-divider" /><AuthPanel onSessionChange={handleSessionChange} onOpenProfile={() => setActivePage('profile')} /><span className="version-label">v{packageJson.version}</span></div>
      </header>

      <main className="workspace">
        <PageBoundary key={activePage}>
        <Suspense fallback={<p role="status" className="page-state">Загружаем раздел…</p>}>
        {activePage === 'builder' && status === 'loading' ? (
          <div role="status" className="state-screen"><div className="loading-mark">TL</div><div className="state-title">Загружаем арсенал</div><div className="loading-line"><span /></div></div>
        ) : activePage === 'builder' && status === 'error' ? (
          <div role="alert" className="page-state"><h2>Не удалось загрузить арсенал</h2>
            <p>{error}</p><button className="button button-primary" onClick={() => setStatus('loading')}>Повторить загрузку</button></div>
        ) : activePage === 'builder' ? (
          <>
        <section className="page-heading">
          <div><div className="eyebrow">ОРУЖЕЙНАЯ МАСТЕРСКАЯ <span> / </span> КОНФИГУРАТОР</div><h1>Конструктор <em>сборок</em></h1><p>Подбери оружие, установи обвес и контролируй характеристики в реальном времени.</p></div>
          <div className="database-counts"><div><strong>{weapons.length}</strong><span>ЕДИНИЦ ОРУЖИЯ</span></div><div><strong>{mods.length}</strong><span>МОДУЛЕЙ В БАЗЕ</span></div></div>
        </section>

        {!presets.length && <p className="price-note" role="status">Изображения пресетов недоступны. Показаны базовые модели оружия.</p>}
        {economyStatus === 'loading' ? <p role="status" className="price-note">Загружаем цены {gameMode.toUpperCase()}…</p> :
          (economyData?.offline || economyStatus === 'error') && <div className="price-note" role="status">
            <span>{economyData?.offline
              ? 'Локальные цены ' + gameMode.toUpperCase() + ' от ' + new Date(economyData.loadedAt).toLocaleString('ru-RU', {timeZone:'UTC'}) + ' UTC. Бюджет ориентировочный. Для подбора по профилю нужны свежие предложения.'
              : 'Нет данных о ценах. Доступны ручная сборка, СБЭУ и META без бюджета.'}</span>
            <button onClick={retryMarket}>Обновить цены</button>
          </div>}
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
          { value: 'personal', label: 'По профилю' },
        ].map((option) => (
          <button
            key={option.value}
            type="button"
            className={`generator-mode-option ${metaBudgetMode === option.value ? 'active' : ''}`}
            onClick={() => { setMetaBudgetMode(option.value); setGeneratorNotice(''); }}
            aria-pressed={metaBudgetMode === option.value}
          >
            {option.label}
          </button>
        ))}
      </div>
      {metaBudgetMode === 'personal' && <div className="purchase-mode">
        {['pvp','pve'].map(m => <button key={m} aria-pressed={gameMode === m}
          onClick={() => { setGameMode(m); setGeneratorNotice(''); }}>{m.toUpperCase()}</button>)}
        <button onClick={() => setActivePage('profile')}>Настроить профиль</button>
        <span>{economyData?.offline ? 'Нет свежих предложений' : 'Только доступные предложения'}</span>
      </div>}
      {metaBudgetMode !== 'none' && (
        <label className="meta-budget-field">
          <span className="generator-mode-caption">{metaBudgetMode === 'personal' ? 'ОРУЖИЕ И ОБВЕС, ₽' : 'БЮДЖЕТ ОБВЕСА, ₽'}</span>
          <input
            type="number"
            min="1"
            step="1"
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

        <BuildLibrary key={playerKey} storageKey={libraryKey(sessionUser?.id, gameMode)} mode={gameMode}
          weapons={weapons} modsById={modsById} weapon={weapon} installed={installed} onOpen={openSnapshot} />
        <div className="builder-grid">
          <aside className="panel weapon-panel">
            <div className="panel-heading"><div><span className="section-index">01</span><h2>Выбор оружия</h2></div><span className="panel-kicker">АРСЕНАЛ</span></div>
            <label className="search-box"><span className="search-icon">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск оружия…" /><kbd>⌕</kbd></label>
            <div className="weapon-list-label"><span>ДОСТУПНОЕ ОРУЖИЕ</span><span>{visibleWeapons.length} / {weapons.length}</span></div>
            <div className="weapon-list">
              {visibleWeapons.map((item) => (
                <button key={item.id} className={`weapon-row ${selected === item.id ? 'active' : ''}`} onClick={() => chooseWeapon(item.id)}>
                  <ItemImage item={item} preset={presetsById.get(item.properties?.defaultPreset)} />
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
                <div className="weapon-identity"><ItemImage item={weapon} preset={weaponPreset} variant="large" className="weapon-hero-image" /><div className="weapon-identity-copy"><span>ВЫБРАННАЯ ПЛАТФОРМА</span><h3>{weapon.name}</h3><p>{weapon.shortName || 'Оружейная платформа'} <i>•</i> {caliber}</p></div><span className="selected-tag">ВЫБРАНО</span></div>
                <div className="slots-toolbar"><span>УСТАНОВКА МОДУЛЕЙ</span><span>{installedMods.length} УСТАНОВЛЕНО</span></div>
                <div className="slots-scroll"><SlotList owner={weapon} path="" ctx={ctx} /></div>
                <div className="build-actions"><span className="build-hint">{validation.valid ? 'Совместимость проверена.' : validation.errors[0]}</span><button className="button button-ghost" onClick={resetBuild} disabled={!installedMods.length}>↺ Сбросить сборку</button></div>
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
                    <span>{economyStatus === 'ready' ? (economyData.offline ? 'ЛОКАЛЬНЫЕ ЦЕНЫ' : 'TARKOV.DEV') : economyStatus === 'loading' ? 'ЗАГРУЗКА' : 'НЕДОСТУПНО'}</span>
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
                            <small>{item.source === 'flea' ? 'Барахолка' : item.source === 'trader' ? `Торговец: ${item.trader || 'неизвестен'}` : 'Источник неизвестен'} · {economyData.offline ? 'Уточни наличие' : item.status === 'available' ? 'Доступно' : item.status === 'unavailable' ? 'Недоступно' : 'Проверить профиль'}</small>
                          </div>
                        ))}
                      </div>
                      <div className="economy-note">Доступность зависит от уровня персонажа, торговцев, репутации и выполненных квестов.</div>
                    </>
                  )}
                </section>
                {economyStatus === 'ready' && !economyData.offline &&
                  <ShoppingList economy={buildEconomy} validation={validation} mode={gameMode} loadedAt={economyData.loadedAt} />}
                <div className="installed-section"><div className="installed-heading"><span>УСТАНОВЛЕННЫЕ МОДУЛИ</span><span>{installedMods.length}</span></div>
                  {installedMods.length ? <ul className="installed-list">{installedMods.map((mod, i) => <li key={mod.id + ':' + i}><ItemImage item={mod} /><span className="installed-check">✓</span><span>{mod.name}</span></li>)}</ul> : <div className="no-mods">Пока нет установленных модулей</div>}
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
        ) : activePage === 'maps' ? (
          <Suspense fallback={<p role="status">Загружаем карты…</p>}>
            <Atlas key={route} route={route} context={economyContext} mode={gameMode} setMode={setGameMode} sessionUser={sessionUser}/>
          </Suspense>
        ) : activePage === 'quests' ? <Quests profile={economyContext?.profile?.data} key={playerKey} mode={gameMode} setMode={setGameMode} sessionUser={sessionUser} /> : activePage === 'profile' ? <Profile key={playerKey} mode={gameMode} setMode={setGameMode} sessionUser={sessionUser} /> : null}
        </Suspense>
        </PageBoundary>
      </main>
    </div>
  );
}
