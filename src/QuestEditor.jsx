import { useMemo, useState } from 'react';
import { supabase } from './supabase';
import './QuestEditor.css';

const asList = (value) => Array.isArray(value) ? value : [];
const splitLines = (value) => String(value ?? '').split('\n').map((x) => x.trim()).filter(Boolean);
const makeObjective = (index = 0) => ({ id: `objective-${index + 1}`, description: '', type: 'taskStatus', optional: false, maps: [], items: [] });
const makeCard = () => ({ title: '', map: '', text: '', key: '', where: '' });

function TextList({ title, value, onChange, placeholder }) {
  const items = asList(value);
  return <section className="qe-subsection"><div className="qe-subhead"><strong>{title}</strong><button type="button" onClick={() => onChange([...items, ''])}>＋ Добавить</button></div>{items.map((item, index) => <div className="qe-row" key={index}><input value={item} onChange={(e) => onChange(items.map((x, i) => i === index ? e.target.value : x))} placeholder={placeholder || 'Введите текст'} /><button type="button" className="qe-remove" aria-label="Удалить" onClick={() => onChange(items.filter((_, i) => i !== index))}>×</button></div>)}{!items.length && <p className="qe-empty">Пока ничего не добавлено.</p>}</section>;
}

function CardList({ title, value, onChange, kind = 'guide' }) {
  const items = asList(value);
  return <section className="qe-subsection"><div className="qe-subhead"><strong>{title}</strong><button type="button" onClick={() => onChange([...items, kind === 'step' ? { title: '', map: '', text: '' } : makeCard()])}>＋ Добавить</button></div>{items.map((item, index) => <div className="qe-card-row" key={index}><div className="qe-card-title"><b>{kind === 'step' ? `Шаг ${index + 1}` : `${title.slice(0, -1)} ${index + 1}`}</b><button type="button" className="qe-remove" onClick={() => onChange(items.filter((_, i) => i !== index))}>Удалить</button></div><input value={item.title || ''} placeholder="Название" onChange={(e) => onChange(items.map((x, i) => i === index ? { ...x, title: e.target.value } : x))} />{kind !== 'step' && <input value={item.map || ''} placeholder="Карта / место" onChange={(e) => onChange(items.map((x, i) => i === index ? { ...x, map: e.target.value } : x))} />}{title === 'Источники' && <input value={item.url || ''} placeholder="Ссылка на источник (URL)" onChange={(e) => onChange(items.map((x, i) => i === index ? { ...x, url: e.target.value } : x))} />}<textarea rows="2" value={item.text || ''} placeholder={kind === 'step' ? 'Что нужно сделать на этом шаге' : 'Подробности'} onChange={(e) => onChange(items.map((x, i) => i === index ? { ...x, text: e.target.value } : x))} />{kind !== 'step' && <div className="qe-two"><input value={item.key || ''} placeholder="Ключ (если нужен)" onChange={(e) => onChange(items.map((x, i) => i === index ? { ...x, key: e.target.value } : x))} /><input value={item.where || ''} placeholder="Где найти" onChange={(e) => onChange(items.map((x, i) => i === index ? { ...x, where: e.target.value } : x))} /></div>}</div>)}{!items.length && <p className="qe-empty">Пока ничего не добавлено.</p>}</section>;
}

function RewardEditor({ title, value, onChange }) {
  const rewards = value || { items: [], traderStanding: [] };
  const items = asList(rewards.items);
  const standings = asList(rewards.traderStanding);
  return <section className="qe-subsection"><div className="qe-subhead"><strong>{title}</strong><button type="button" onClick={() => onChange({ ...rewards, items: [...items, { name: '', count: 1 }] })}>＋ Предмет</button></div>{items.map((item, index) => <div className="qe-two qe-reward-row" key={index}><input value={item.name || ''} placeholder="Название предмета" onChange={(e) => onChange({ ...rewards, items: items.map((x, i) => i === index ? { ...x, name: e.target.value } : x) })} /><input type="number" min="1" value={item.count ?? 1} aria-label="Количество" onChange={(e) => onChange({ ...rewards, items: items.map((x, i) => i === index ? { ...x, count: Number(e.target.value) || 1 } : x) })} /><button type="button" className="qe-remove" onClick={() => onChange({ ...rewards, items: items.filter((_, i) => i !== index) })}>×</button></div>)}<div className="qe-subhead qe-subhead-secondary"><strong>Репутация у торговцев</strong><button type="button" onClick={() => onChange({ ...rewards, traderStanding: [...standings, { trader: '', standing: 0 }] })}>＋ Добавить</button></div>{standings.map((item, index) => <div className="qe-two" key={index}><input value={item.trader || ''} placeholder="Торговец" onChange={(e) => onChange({ ...rewards, traderStanding: standings.map((x, i) => i === index ? { ...x, trader: e.target.value } : x) })} /><input type="number" step="0.01" value={item.standing ?? 0} placeholder="Изменение репутации" onChange={(e) => onChange({ ...rewards, traderStanding: standings.map((x, i) => i === index ? { ...x, standing: Number(e.target.value) || 0 } : x) })} /><button type="button" className="qe-remove" onClick={() => onChange({ ...rewards, traderStanding: standings.filter((_, i) => i !== index) })}>×</button></div>)}</section>;
}

export default function QuestEditor({ mode, task, guide, userId, onClose, onSaved, onDeleted }) {
  const isNew = !task;
  const initial = useMemo(() => task ?? { id: '', name: '', trader: 'Механик', map: 'Любая локация', level: 1, experience: 0, kappa: false, lightkeeper: false, wikiLink: '', requirements: [], objectives: [makeObjective()], startRewards: { items: [], traderStanding: [] }, finishRewards: { items: [], traderStanding: [] } }, [task]);
  const [name, setName] = useState(initial.name || '');
  const [trader, setTrader] = useState(initial.trader || '');
  const [map, setMap] = useState(initial.map || '');
  const [level, setLevel] = useState(initial.level ?? 1);
  const [experience, setExperience] = useState(initial.experience ?? 0);
  const [wikiLink, setWikiLink] = useState(initial.wikiLink || '');
  const [kappa, setKappa] = useState(Boolean(initial.kappa));
  const [lightkeeper, setLightkeeper] = useState(Boolean(initial.lightkeeper));
  const [requirements, setRequirements] = useState(asList(initial.requirements));
  const [objectives, setObjectives] = useState((asList(initial.objectives).length ? initial.objectives : [makeObjective()]).map((objective) => ({ ...objective, mapsText: asList(objective.maps).join(', ') })));
  const [startRewards, setStartRewards] = useState(initial.startRewards || { items: [], traderStanding: [] });
  const [finishRewards, setFinishRewards] = useState(initial.finishRewards || { items: [], traderStanding: [] });
  const [summary, setSummary] = useState(guide?.summary || '');
  const [guideRequirements, setGuideRequirements] = useState(asList(guide?.requirements));
  const [preparation, setPreparation] = useState(asList(guide?.preparation));
  const [previous, setPrevious] = useState(asList(guide?.dependencies?.previous));
  const [next, setNext] = useState(asList(guide?.dependencies?.next));
  const [tips, setTips] = useState(asList(guide?.tips));
  const [notes, setNotes] = useState(asList(guide?.notes));
  const [keys, setKeys] = useState(asList(guide?.keys));
  const [walkthrough, setWalkthrough] = useState(asList(guide?.walkthrough));
  const [locations, setLocations] = useState(asList(guide?.locations));
  const [sources, setSources] = useState(asList(guide?.sources));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  function updateObjective(index, patch) { setObjectives((items) => items.map((x, i) => i === index ? { ...x, ...patch } : x)); }
  async function save(event) {
    event.preventDefault(); setBusy(true); setError('');
    try {
      if (!supabase) throw new Error('Supabase не настроен.');
      if (!name.trim() || !trader.trim() || !map.trim()) throw new Error('Заполни название, торговца и карту.');
      const validObjectives = objectives.filter((x) => String(x.description || '').trim());
      if (!validObjectives.length) throw new Error('Добавь хотя бы одну цель и заполни её описание.');
      const questId = initial.id || `custom-${crypto.randomUUID()}`;
      const quest = { ...initial, id: questId, name: name.trim(), trader: trader.trim(), map: map.trim(), level: Math.max(0, Number(level) || 0), experience: Math.max(0, Number(experience) || 0), wikiLink: wikiLink.trim(), kappa, lightkeeper, requirements: requirements.map((x) => x.trim()).filter(Boolean), objectives: validObjectives.map((x, i) => { const { mapsText, ...objective } = x; return { ...objective, id: x.id || `objective-${i + 1}`, description: x.description.trim(), maps: String(mapsText ?? asList(x.maps).join(', ')).split(',').map((mapName) => mapName.trim()).filter(Boolean), items: asList(x.items) }; }), startRewards, finishRewards };
      const guideData = { summary: summary.trim(), requirements: guideRequirements.filter(Boolean), preparation: preparation.filter(Boolean), dependencies: { previous: previous.filter(Boolean), next: next.filter(Boolean) }, tips: tips.filter(Boolean), notes: notes.filter(Boolean), keys: keys.filter((x) => x.title || x.text), walkthrough: walkthrough.filter((x) => x.title || x.text), locations: locations.filter((x) => x.title || x.text), sources: sources.filter((x) => x.title || x.url) };
      const { error: saveError } = await supabase.from('quests').upsert({ id: questId, mode, quest_data: quest, guide_data: guideData, is_deleted: false, created_by: userId, updated_at: new Date().toISOString() }, { onConflict: 'mode,id' });
      if (saveError) throw saveError;
      onSaved(quest, guideData);
    } catch (err) { setError(err.message || 'Не удалось сохранить квест.'); }
    finally { setBusy(false); }
  }
  async function remove() {
    if (!task || !window.confirm(`Удалить квест «${task.name}» из общей базы ${mode.toUpperCase()}?`)) return;
    setBusy(true); setError('');
    try {
      const { error: deleteError } = await supabase.from('quests').upsert({ id: task.id, mode, quest_data: task, guide_data: guide ?? {}, is_deleted: true, created_by: userId, updated_at: new Date().toISOString() }, { onConflict: 'mode,id' });
      if (deleteError) throw deleteError; onDeleted(task.id);
    } catch (err) { setError(err.message || 'Не удалось удалить квест.'); } finally { setBusy(false); }
  }

  return <div className="quest-editor-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}><section className="quest-editor" role="dialog" aria-modal="true" aria-labelledby="quest-editor-title">
    <header className="quest-editor-header"><div><span>TACTICAL LAB / ADMIN</span><h2 id="quest-editor-title">{isNew ? 'НОВЫЙ КВЕСТ' : 'РЕДАКТИРОВАНИЕ КВЕСТА'}</h2><p>База {mode.toUpperCase()} · изменения увидят все игроки</p></div><button type="button" className="quest-editor-close" onClick={onClose} disabled={busy}>×</button></header>
    <form onSubmit={save}>
      <section className="qe-section"><h3>ОСНОВНАЯ ИНФОРМАЦИЯ</h3><div className="qe-grid">
        <label className="wide">Название квеста<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={180} placeholder="Например, новое задание" /></label>
        <label>Торговец<input value={trader} onChange={(e) => setTrader(e.target.value)} required placeholder="Механик, Прапор..." /></label><label>Карта<input value={map} onChange={(e) => setMap(e.target.value)} required placeholder="Таможня, Лес..." /></label>
        <label>Минимальный уровень<input type="number" min="0" value={level} onChange={(e) => setLevel(e.target.value)} /></label><label>Опыт (EXP)<input type="number" min="0" value={experience} onChange={(e) => setExperience(e.target.value)} /></label>
        <label className="wide">Ссылка на Wiki<input type="url" value={wikiLink} onChange={(e) => setWikiLink(e.target.value)} placeholder="https://..." /></label>
        <label className="qe-check"><input type="checkbox" checked={kappa} onChange={(e) => setKappa(e.target.checked)} /> Требуется для контейнера «Каппа»</label><label className="qe-check"><input type="checkbox" checked={lightkeeper} onChange={(e) => setLightkeeper(e.target.checked)} /> Связан со Светоносцем</label>
      </div></section>
      <section className="qe-section"><h3>УСЛОВИЯ И ЦЕЛИ</h3><TextList title="Условия открытия" value={requirements} onChange={setRequirements} placeholder="Например: выполнить предыдущий квест" />
        <div className="qe-subhead"><strong>Цели задания</strong><button type="button" onClick={() => setObjectives((x) => [...x, makeObjective(x.length)])}>＋ Добавить цель</button></div>
        {objectives.map((objective, index) => <div className="qe-objective" key={objective.id || index}><div className="qe-card-title"><b>Цель {index + 1}</b><button type="button" className="qe-remove" onClick={() => setObjectives((x) => x.filter((_, i) => i !== index))}>Удалить</button></div>
          <textarea rows="2" value={objective.description || ''} onChange={(e) => updateObjective(index, { description: e.target.value })} placeholder="Что нужно сделать игроку?" />
          <div className="qe-two"><label>Тип цели<select value={objective.type || 'taskStatus'} onChange={(e) => updateObjective(index, { type: e.target.value })}><option value="taskStatus">Обычная цель</option><option value="shoot">Устранить противников</option><option value="findItem">Найти предмет</option><option value="giveItem">Передать предмет</option><option value="plantItem">Установить предмет</option><option value="findQuestItem">Найти квестовый предмет</option><option value="giveQuestItem">Передать квестовый предмет</option><option value="plantQuestItem">Установить квестовый предмет</option><option value="visit">Посетить место</option><option value="mark">Пометить объект</option></select></label><label>Локации через запятую<input value={objective.mapsText ?? asList(objective.maps).join(', ')} onChange={(e) => updateObjective(index, { mapsText: e.target.value })} placeholder="Таможня, Лес" /></label></div>
          <label className="qe-check"><input type="checkbox" checked={Boolean(objective.optional)} onChange={(e) => updateObjective(index, { optional: e.target.checked })} /> Необязательная цель</label>
        </div>)}
      </section>
      <section className="qe-section"><h3>НАГРАДЫ</h3><RewardEditor title="Награды за принятие квеста" value={startRewards} onChange={setStartRewards} /><RewardEditor title="Награды за выполнение" value={finishRewards} onChange={setFinishRewards} /></section>
      <section className="qe-section"><h3>ПОДСКАЗКИ И РУКОВОДСТВО</h3><label className="qe-full">Краткое описание<textarea rows="3" value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Кратко опиши суть задания и важные моменты" /></label>
        <TextList title="Дополнительные требования" value={guideRequirements} onChange={setGuideRequirements} /><TextList title="Подготовка к рейду" value={preparation} onChange={setPreparation} /><TextList title="Предыдущие задания" value={previous} onChange={setPrevious} /><TextList title="Что открывается после" value={next} onChange={setNext} /><TextList title="Полезные подсказки" value={tips} onChange={setTips} /><TextList title="Важные нюансы" value={notes} onChange={setNotes} />
        <CardList title="Ключи и закрытые двери" value={keys} onChange={setKeys} /><CardList title="Пошаговое прохождение" kind="step" value={walkthrough} onChange={setWalkthrough} /><CardList title="Где искать предметы" value={locations} onChange={setLocations} /><CardList title="Источники" value={sources} onChange={setSources} />
      </section>
      {error && <div className="quest-editor-error">{error}</div>}
      <footer className="quest-editor-footer">{!isNew && <button type="button" className="quest-editor-delete" onClick={remove} disabled={busy}>Удалить квест</button>}<span /><button type="button" className="quest-editor-cancel" onClick={onClose} disabled={busy}>Отмена</button><button type="submit" className="quest-editor-save" disabled={busy}>{busy ? 'СОХРАНЯЮ…' : 'СОХРАНИТЬ И ОПУБЛИКОВАТЬ'}</button></footer>
    </form>
  </section></div>;
}
