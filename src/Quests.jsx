import { useEffect, useMemo, useState } from 'react';
import { isSupabaseConfigured, supabase } from './supabase';
import QuestEditor from './QuestEditor';
import QuestImport from './QuestImport';
import './Quests.css';

const DATA = `${import.meta.env.BASE_URL}data/`;
const progressKey = (mode) => `tactical-lab-quests-guest-${mode}`;

// Формат прогресса: { completed: [id квестов], checks: { 'квест:цель': true, 'квест:цель#2': true } }
// Старый формат { completed: [...] } читается без потерь.
function readProgress(mode) {
  try {
    const value = JSON.parse(localStorage.getItem(progressKey(mode)));
    return { completed: value?.completed ?? [], checks: value?.checks ?? {} };
  } catch {
    return { completed: [], checks: {} };
  }
}

function saveProgress(mode, value) {
  try { localStorage.setItem(progressKey(mode), JSON.stringify(value)); } catch { /* хранилище недоступно */ }
}

// Подпись галочки зависит от типа цели
const CHECK_LABELS = {
  findItem: 'Нашёл',
  findQuestItem: 'Нашёл',
  giveItem: 'Передал',
  giveQuestItem: 'Передал',
  plantItem: 'Установил',
  plantQuestItem: 'Установил',
};
const checkLabel = (objective) => CHECK_LABELS[objective.type] ?? 'Выполнено';

const objectiveKey = (task, objective, index) => `${task.id}:${objective.id ?? index}`;
const itemKey = (key, itemIndex) => `${key}#${itemIndex}`;

function taskProgress(task, checks, questDone) {
  const required = task.objectives
    .map((objective, index) => ({ objective, index }))
    .filter(({ objective }) => !objective.optional);
  const total = required.length;
  const done = questDone
    ? total
    : required.filter(({ objective, index }) => checks[objectiveKey(task, objective, index)]).length;
  return { done, total };
}

function rewardLines(r) {
  if (!r) return [];
  const out = (r.items ?? []).map((x) => `${x.name}${x.count > 1 ? ` × ${x.count}` : ''}`);
  (r.traderStanding ?? []).forEach((x) => out.push(`${x.trader}: ${x.standing > 0 ? '+' : ''}${x.standing} репутации`));
  [
    ['traderUnlock', 'Открытие торговца'],
    ['offerUnlock', 'Открытие предмета'],
    ['craftUnlock', 'Открытие крафта'],
    ['achievement', 'Достижение'],
    ['skillLevelReward', 'Навык'],
  ].forEach(([key, title]) => { if (r[key]) out.push(`${title}: ${r[key]}`); });
  return out;
}

// Подсказки лежат в public/data/quest-hints.json (см. файл-шаблон). Если файла нет — просто не показываются.
const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е');

function questHint(task, hints) {
  return hints.quests?.[task.id] ?? hints.quests?.[task.name] ?? null;
}


function GuideList({ title, items, compact = false }) {
  return <section className={`quest-detail-section ${compact ? 'quest-guide-compact' : ''}`}><h3>{title}</h3><ul className="quest-plain-list">{items.map((x, i) => <li key={i}>{typeof x === 'string' ? x : <><strong>{x.title}</strong>{x.text ? ` — ${x.text}` : ''}</>}</li>)}</ul></section>;
}

function GuideCard({ item }) {
  return <div className="quest-guide-card"><strong>{item.title}</strong>{item.map && <small>{item.map}</small>}{item.text && <p>{item.text}</p>}{item.key && <p><b>Ключ:</b> {item.key}</p>}{item.where && <p><b>Где найти:</b> {item.where}</p>}</div>;
}

export default function Quests() {
  const [mode, setMode] = useState('pvp');
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [trader, setTrader] = useState('all');
  const [map, setMap] = useState('all');
  const [status, setStatus] = useState('all');
  const [selectedId, setSelectedId] = useState('');
  const [progress, setProgress] = useState(() => readProgress('pvp'));
  const [hints, setHints] = useState({});
  const [guides, setGuides] = useState({});
  const [databaseGuides, setDatabaseGuides] = useState({});
  const [sessionUser, setSessionUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [syncWarning, setSyncWarning] = useState('');
  const [loadedProgressKey, setLoadedProgressKey] = useState('');

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return undefined;
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setSessionUser(data.session?.user ?? null); });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setSessionUser(session?.user ?? null);
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!supabase) return undefined;
    const channel = supabase.channel('tactical-lab-quests-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'quests' }, () => {
        setReloadVersion((value) => value + 1);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  useEffect(() => {
    let alive = true;
    async function checkAdmin() {
      if (!sessionUser?.id || !supabase) { setIsAdmin(false); return; }
      const { data, error: roleError } = await supabase.from('user_roles').select('role')
        .eq('user_id', sessionUser.id).eq('role', 'admin').maybeSingle();
      if (alive) setIsAdmin(!roleError && Boolean(data));
    }
    checkAdmin();
    return () => { alive = false; };
  }, [sessionUser?.id]);

  useEffect(() => {
    let alive = true;
    fetch(`${DATA}quest-hints.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => { if (alive) setHints(d ?? {}); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`${DATA}quest-guides.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) => { if (alive) setGuides(d ?? {}); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    const userId = sessionUser?.id ?? null;
    const ownerKey = `${userId ?? 'guest'}:${mode}`;

    setLoadedProgressKey('');
    setProgress({ completed: [], checks: {} });
    setSyncWarning('');
    setQuery(''); setTrader('all'); setMap('all'); setStatus('all');

    async function loadProgress() {
      if (userId && supabase) {
        const { data, error } = await supabase
          .from('quest_progress')
          .select('quest_id, completed, checks')
          .eq('user_id', userId)
          .eq('mode', mode);

        if (!alive) return;
        if (error) {
          setSyncWarning(`Не удалось загрузить прогресс: ${error.message}`);
          return;
        }

        const rows = data ?? [];
        const completed = rows.filter((row) => row.completed).map((row) => row.quest_id);
        const checks = rows.reduce((result, row) => {
          Object.assign(result, row.checks ?? {});
          return result;
        }, {});

        setProgress({ completed, checks });
        setLoadedProgressKey(ownerKey);
      } else {
        if (!alive) return;
        setProgress(readProgress(mode));
        setLoadedProgressKey(ownerKey);
      }
    }

    loadProgress();
    return () => { alive = false; };
  }, [mode, sessionUser?.id]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    setSyncWarning('');
    setDatabaseGuides({});
    async function loadQuestData() {
      try {
        const response = await fetch(`${DATA}quests-${mode}.json`);
        if (!response.ok) throw new Error('Файлы заданий не найдены. Выполни node scripts/update-quests.mjs');
        const baseData = await response.json();
        const taskMap = new Map((baseData.tasks ?? []).map((task) => [task.id, task]));
        const guideMap = {};
        if (supabase) {
          const { data: rows, error: databaseError } = await supabase.from('quests')
            .select('id, quest_data, guide_data, is_deleted').eq('mode', mode);
          if (databaseError) {
            setSyncWarning('Облачная база квестов пока не подключена. Выполни SQL-скрипт этапа 2 в Supabase.');
          } else {
            (rows ?? []).forEach((row) => {
              if (row.is_deleted) taskMap.delete(row.id);
              else {
                if (row.quest_data) taskMap.set(row.id, row.quest_data);
                if (row.guide_data) guideMap[row.id] = row.guide_data;
              }
            });
          }
        }
        if (!alive) return;
        const nextTasks = [...taskMap.values()];
        setTasks(nextTasks);
        setDatabaseGuides(guideMap);
        setSelectedId((current) => nextTasks.some((task) => task.id === current) ? current : (nextTasks[0]?.id ?? ''));
        setLoading(false);
      } catch (loadError) {
        if (alive) { setError(loadError.message); setLoading(false); }
      }
    }
    loadQuestData();
    return () => { alive = false; };
  }, [mode, reloadVersion]);

  const completed = progress.completed;
  const checks = progress.checks;
  const completedSet = useMemo(() => new Set(completed), [completed]);

  const traders = useMemo(() => [...new Set(tasks.map((x) => x.trader))].sort((a, b) => a.localeCompare(b, 'ru')), [tasks]);
  const maps = useMemo(() => [...new Set(tasks.map((x) => x.map))].sort((a, b) => a.localeCompare(b, 'ru')), [tasks]);

  const filtered = useMemo(() => tasks.filter((t) => {
    const done = completedSet.has(t.id);
    const { done: objDone } = taskProgress(t, checks, done);
    const text = `${t.name} ${t.trader} ${t.map} ${t.objectives.map((o) => o.description).join(' ')}`.toLowerCase();
    const statusOk =
      status === 'all' ||
      (status === 'done' && done) ||
      (status === 'active' && !done) ||
      (status === 'partial' && !done && objDone > 0);
    return (!query || text.includes(query.toLowerCase()))
      && (trader === 'all' || t.trader === trader)
      && (map === 'all' || t.map === map)
      && statusOk;
  }), [tasks, completedSet, checks, query, trader, map, status]);

  const selected = tasks.find((t) => t.id === selectedId) ?? filtered[0] ?? null;
  const mergedGuides = useMemo(() => ({ ...guides, quests: { ...(guides.quests ?? {}), ...databaseGuides } }), [guides, databaseGuides]);
  const selectedGuide = selected ? (mergedGuides.quests?.[selected.id] ?? {}) : {};
  const percent = tasks.length ? Math.round((completed.length / tasks.length) * 100) : 0;

  function update(change, questId) {
    const ownerKey = `${sessionUser?.id ?? 'guest'}:${mode}`;
    if (loadedProgressKey !== ownerKey) return;

    const next = change(progress);
    setProgress(next);

    if (!sessionUser?.id || !supabase) {
      saveProgress(mode, next);
      return;
    }

    const checks = Object.fromEntries(
      Object.entries(next.checks).filter(([key]) => key.startsWith(`${questId}:`))
    );
    const completed = next.completed.includes(questId);

    async function saveCloudProgress() {
      let result;

      if (!completed && Object.keys(checks).length === 0) {
        result = await supabase.from('quest_progress').delete()
          .eq('user_id', sessionUser.id)
          .eq('mode', mode)
          .eq('quest_id', questId);
      } else {
        result = await supabase.from('quest_progress').upsert({
          user_id: sessionUser.id,
          mode,
          quest_id: questId,
          completed,
          checks,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,mode,quest_id' });
      }

      if (result.error) {
        setSyncWarning(`Не удалось сохранить прогресс: ${result.error.message}`);
      }
    }

    saveCloudProgress();
  }

  function toggleQuest(id) {
    update((current) => {
      const next = current.completed.includes(id)
        ? current.completed.filter((x) => x !== id)
        : [...current.completed, id];
      return { ...current, completed: next };
    }, id);
  }

  // Галочка на всей цели (для целей со списком предметов — сразу на все предметы)
  function toggleObjective(task, objective, index) {
    update((current) => {
      const key = objectiveKey(task, objective, index);
      const value = !current.checks[key];
      const nextChecks = { ...current.checks };
      const set = (k) => { if (value) nextChecks[k] = true; else delete nextChecks[k]; };
      set(key);
      (objective.items ?? []).forEach((_, j) => set(itemKey(key, j)));
      return { ...current, checks: nextChecks };
    }, task.id);
  }

  // Галочка на одном предмете; цель считается выполненной, когда отмечены все предметы
  function toggleItem(task, objective, index, itemIndex) {
    update((current) => {
      const key = objectiveKey(task, objective, index);
      const k = itemKey(key, itemIndex);
      const nextChecks = { ...current.checks };
      if (nextChecks[k]) delete nextChecks[k]; else nextChecks[k] = true;
      const all = (objective.items ?? []).every((_, j) => nextChecks[itemKey(key, j)]);
      if (all) nextChecks[key] = true; else delete nextChecks[key];
      return { ...current, checks: nextChecks };
    }, task.id);
  }

  const selectedDone = selected ? completedSet.has(selected.id) : false;
  const selectedProgress = selected ? taskProgress(selected, checks, selectedDone) : { done: 0, total: 0 };
  const readyToFinish = selected && !selectedDone && selectedProgress.total > 0 && selectedProgress.done === selectedProgress.total;

  return (
    <section className="quests-page">
      <div className="quests-heading">
        <div>
          <div className="quests-kicker">TACTICAL LAB / PROGRESSION</div>
          <h1>ЗАДАНИЯ</h1>
          <p>Отслеживай прохождение Escape from Tarkov</p>
        </div>
        <div className="quests-heading-actions">
          {isAdmin && <><button className="quest-admin-add" onClick={() => { setEditingTask(null); setEditorOpen(true); }}>＋ ДОБАВИТЬ КВЕСТ</button><button className="quest-admin-add quest-admin-import" onClick={() => setImportOpen(true)}>⇧ ИМПОРТ ФАЙЛА</button></>}
          <div className="quests-mode-switch">
          <button className={mode === 'pvp' ? 'active' : ''} onClick={() => setMode('pvp')}>PVP</button>
          <button className={mode === 'pve' ? 'active' : ''} onClick={() => setMode('pve')}>PVE</button>
          </div>
        </div>
      </div>

      <div className="quests-overview">
        <div className="quest-stat"><span>ВСЕГО ЗАДАНИЙ</span><strong>{tasks.length}</strong></div>
        <div className="quest-stat"><span>ВЫПОЛНЕНО</span><strong>{completed.length}</strong></div>
        <div className="quest-stat quest-progress-stat">
          <span>ОБЩИЙ ПРОГРЕСС</span><strong>{percent}%</strong>
          <div className="quest-progress-track"><i style={{ width: `${percent}%` }} /></div>
        </div>
      </div>

      {loading && <div className="quests-message">Загружаю задания...</div>}
      {error && <div className="quests-message quests-error">{error}</div>}
      {syncWarning && <div className="quests-message quests-sync-warning">{syncWarning}</div>}

      {!loading && !error && (
        <div className="quests-layout">
          <aside className="quests-list-panel">
            <div className="quests-search">
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск задания..." />
            </div>
            <div className="quests-filters">
              <select value={trader} onChange={(e) => setTrader(e.target.value)}>
                <option value="all">Все торговцы</option>
                {traders.map((x) => <option key={x}>{x}</option>)}
              </select>
              <select value={map} onChange={(e) => setMap(e.target.value)}>
                <option value="all">Все локации</option>
                {maps.map((x) => <option key={x}>{x}</option>)}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">Все статусы</option>
                <option value="active">Не выполнено</option>
                <option value="partial">В процессе</option>
                <option value="done">Выполнено</option>
              </select>
            </div>
            <div className="quests-list-caption">{filtered.length} ЗАДАНИЙ</div>
            <div className="quests-list">
              {filtered.map((t) => {
                const done = completedSet.has(t.id);
                const p = taskProgress(t, checks, done);
                return (
                  <button
                    key={t.id}
                    className={`quest-row ${selected?.id === t.id ? 'selected' : ''} ${done ? 'completed' : ''}`}
                    onClick={() => setSelectedId(t.id)}
                  >
                    <span className="quest-row-check">{done ? '✓' : ''}</span>
                    <span className="quest-row-main">
                      <strong>{t.name}</strong>
                      <small>{t.trader} · {t.map}</small>
                    </span>
                    {!done && p.done > 0 && <span className="quest-row-progress">{p.done}/{p.total}</span>}
                    <span className="quest-row-level">{t.level}</span>
                  </button>
                );
              })}
              {!filtered.length && <div className="quests-empty">Ничего не найдено</div>}
            </div>
          </aside>

          <article className="quest-detail-panel">
            {selected ? (
              <>
                <div className="quest-detail-top">
                  <div>
                    <div className="quest-detail-meta">{selected.trader} · {selected.map}</div>
                    <h2>{selected.name}</h2>
                    <div className="quest-tags">
                      <span>УРОВЕНЬ {selected.level}+</span>
                      {selected.kappa && <span className="gold">КЕЙПА</span>}
                      {selected.lightkeeper && <span>СВЕТОНОСЕЦ</span>}
                      <span>{selected.experience.toLocaleString('ru-RU')} EXP</span>
                    </div>
                  </div>
                  <div className="quest-detail-actions">
                  {isAdmin && <button className="quest-edit-button" onClick={() => { setEditingTask(selected); setEditorOpen(true); }}>РЕДАКТИРОВАТЬ</button>}
                  <button
                    className={`quest-complete-button ${selectedDone ? 'is-done' : ''} ${readyToFinish ? 'is-ready' : ''}`}
                    onClick={() => toggleQuest(selected.id)}
                  >
                    {selectedDone ? '✓ ВЫПОЛНЕНО' : readyToFinish ? 'ВСЕ ЦЕЛИ ГОТОВЫ · ЗАВЕРШИТЬ' : 'ОТМЕТИТЬ ВЫПОЛНЕННЫМ'}
                  </button>
                  </div>
                </div>

                {(() => {
                  const guide = mergedGuides.quests?.[selected.id] ?? {};
                  const legacyHint = questHint(selected, hints)?.text;
                  const hasGuide = guide.summary || guide.requirements?.length || guide.dependencies?.previous?.length || guide.dependencies?.next?.length || guide.preparation?.length || guide.keys?.length || guide.walkthrough?.length || guide.locations?.length || guide.tips?.length || guide.notes?.length || legacyHint;
                  if (!hasGuide) return null;
                  return (
                    <div className="quest-guide">
                      {guide.summary && <section className="quest-guide-intro"><h3>О ЧЁМ ЗАДАНИЕ</h3><p>{guide.summary}</p></section>}
                      {guide.requirements?.length > 0 && <GuideList title="ТРЕБОВАНИЯ И УСЛОВИЯ" items={guide.requirements} />}
                      {(guide.dependencies?.previous?.length > 0 || guide.dependencies?.next?.length > 0) && (
                        <section className="quest-detail-section"><h3>ЗАВИСИМОСТИ</h3>
                          {guide.dependencies.previous?.length > 0 && <GuideList title="Что нужно выполнить до этого" items={guide.dependencies.previous} compact />}
                          {guide.dependencies.next?.length > 0 && <GuideList title="Что открывается после" items={guide.dependencies.next} compact />}
                        </section>
                      )}
                      {guide.preparation?.length > 0 && <GuideList title="ЧТО ВЗЯТЬ С СОБОЙ" items={guide.preparation} />}
                      {guide.keys?.length > 0 && <section className="quest-detail-section"><h3>КЛЮЧИ И ЗАКРЫТЫЕ ДВЕРИ</h3><div className="quest-guide-cards">{guide.keys.map((x, i) => <GuideCard key={i} item={x} />)}</div></section>}
                      {guide.walkthrough?.length > 0 && <section className="quest-detail-section"><h3>ПОШАГОВОЕ ПРОХОЖДЕНИЕ</h3><ol className="quest-guide-steps">{guide.walkthrough.map((x, i) => <li key={i}><span>{String(i + 1).padStart(2, '0')}</span><div><strong>{x.title}</strong>{x.text && <p>{x.text}</p>}{x.map && <small>Локация: {x.map}</small>}</div></li>)}</ol></section>}
                      {guide.locations?.length > 0 && <section className="quest-detail-section"><h3>ГДЕ ИСКАТЬ ПРЕДМЕТЫ</h3><div className="quest-guide-cards">{guide.locations.map((x, i) => <GuideCard key={i} item={x} />)}</div></section>}
                      {(guide.tips?.length > 0 || legacyHint) && <section className="quest-guide-tips"><h3>ПОЛЕЗНО ЗНАТЬ</h3>{legacyHint && <p>{legacyHint}</p>}{guide.tips?.map((x, i) => <p key={i}>{x}</p>)}</section>}
                      {guide.notes?.length > 0 && <GuideList title="ВАЖНЫЕ НЮАНСЫ" items={guide.notes} />}
                      {guide.sources?.length > 0 && <div className="quest-guide-sources"><span>ИСТОЧНИКИ:</span>{guide.sources.map((x, i) => <a key={i} href={x.url} target="_blank" rel="noreferrer">{x.title}</a>)}</div>}
                    </div>
                  );
                })()}

                <section className="quest-detail-section">
                  <h3>ЦЕЛИ ЗАДАНИЯ <span>{selectedProgress.done}/{selectedProgress.total}</span></h3>
                  <div className="quest-objectives">
                    {selected.objectives.map((o, i) => {
                      const key = objectiveKey(selected, o, i);
                      const checked = selectedDone || !!checks[key];
                      const items = o.items ?? [];
                      return (
                        <div className={`quest-objective ${checked ? 'is-checked' : ''}`} key={key}>
                          <span className="objective-index">{String(i + 1).padStart(2, '0')}</span>
                          <div className="objective-body">
                            <p>{o.description}</p>
                            {o.optional && <small>Дополнительная цель</small>}
                            {items.length === 1 && (
                              <small>{items[0].name} × {items[0].count}{items[0].foundInRaid ? ' · найденный в рейде' : ''}</small>
                            )}
                            {items.length > 1 && (
                              <ul className="objective-items">
                                {items.map((item, j) => (
                                  <li key={j}>
                                    <label>
                                      <input
                                        type="checkbox"
                                        checked={selectedDone || !!checks[itemKey(key, j)]}
                                        disabled={selectedDone}
                                        onChange={() => toggleItem(selected, o, i, j)}
                                      />
                                      <span>{item.name} × {item.count}{item.foundInRaid ? ' · в рейде' : ''}</span>
                                    </label>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                          <div className="objective-side">
                            <span className="objective-type">{o.type}</span>
                            <label className={`objective-check ${checked ? 'on' : ''}`}>
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={selectedDone}
                                onChange={() => toggleObjective(selected, o, i)}
                              />
                              <span>{checkLabel(o)}</span>
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {selected.requirements.length > 0 && (
                  <section className="quest-detail-section">
                    <h3>УСЛОВИЯ ОТКРЫТИЯ</h3>
                    <ul className="quest-plain-list">{selected.requirements.map((x, i) => <li key={i}>{x}</li>)}</ul>
                  </section>
                )}

                <section className="quest-detail-section">
                  <h3>НАГРАДЫ ЗА ВЫПОЛНЕНИЕ</h3>
                  {rewardLines(selected.finishRewards).length
                    ? <ul className="quest-plain-list">{rewardLines(selected.finishRewards).map((x, i) => <li key={i}>{x}</li>)}</ul>
                    : <p className="quest-muted">Награды не указаны.</p>}
                </section>

                {selected.wikiLink && (
                  <a className="quest-wiki-link" href={selected.wikiLink} target="_blank" rel="noreferrer">
                    ОТКРЫТЬ СТРАНИЦУ ЗАДАНИЯ ↗
                  </a>
                )}
              </>
            ) : (
              <div className="quests-empty">Выбери задание из списка</div>
            )}
          </article>
        </div>
      )}
      {importOpen && isAdmin && <QuestImport mode={mode} userId={sessionUser?.id} onClose={() => setImportOpen(false)} onImported={() => { setImportOpen(false); setReloadVersion((value) => value + 1); }} />}
      {editorOpen && isAdmin && <QuestEditor
        mode={mode}
        task={editingTask}
        guide={editingTask ? selectedGuide : {}}
        userId={sessionUser?.id}
        onClose={() => setEditorOpen(false)}
        onSaved={(savedTask, savedGuide) => {
          setDatabaseGuides((current) => ({ ...current, [savedTask.id]: savedGuide }));
          setSelectedId(savedTask.id); setEditorOpen(false); setReloadVersion((value) => value + 1);
        }}
        onDeleted={(deletedId) => {
          setEditorOpen(false); setSelectedId((current) => current === deletedId ? '' : current);
          setReloadVersion((value) => value + 1);
        }}
      />}
    </section>
  );
}
