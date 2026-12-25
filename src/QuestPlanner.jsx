import { useMemo, useState } from 'react';
import { planQuests, requiredItems } from './questPlanner.js';
import './QuestPlanner.css';

const tabs = { available: 'Доступные', next: 'Следующие', later: 'Другие условия' };

function readMarks(key) {
  try { return JSON.parse(localStorage.getItem(key)) ?? {}; }
  catch { return {}; }
}

export default function QuestPlanner({ tasks, progress, profile, owner, onSelect }) {
  const [group, setGroup] = useState('available');
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState('');
  const storageKey = 'tl-quest-supplies:' + owner;
  const [marks, setMarks] = useState(() => readMarks(storageKey));
  const [warning, setWarning] = useState('');
  const groups = useMemo(() => planQuests(tasks, progress, profile), [tasks, progress, profile]);
  const items = useMemo(() => requiredItems(all ? tasks : groups[group].map(r => r.task), progress),
    [all, tasks, groups, group, progress]);

  function toggle(id) {
    const next = { ...marks };
    if (next[id]) delete next[id];
    else next[id] = true;
    setMarks(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setWarning('');
    } catch { setWarning('Не удалось сохранить отметки в браузере.'); }
  }

  return <details className="planner">
    <summary>Планировщик <span>{groups.available.length} доступно · {groups.next.length} дальше</span></summary>
    <p>По отмеченному прогрессу и профилю. Начатые задания определяются по отмеченным целям. Таймеры, фракцию и особые условия проверь в игре.</p>
    {!profile?.playerLevel && <p>Укажи уровень в профиле для более точного подбора.</p>}
    <div className="planner-tabs">{Object.entries(tabs).map(([key, title]) =>
      <button key={key} aria-pressed={group === key} onClick={() => setGroup(key)}>{title} · {groups[key].length}</button>
    )}</div>
    <div className="planner-columns">
      <section>
        <h3>Задания</h3>
        <div className="plan-scroll">
          {!groups[group].length && <p>Нет заданий в этой группе.</p>}
          {groups[group].map(({ task, reasons }) =>
            <button key={task.id} className="plan-quest" onClick={() => onSelect(task.id)}>
              <b>{task.name}</b><small>{task.trader} · {task.map}</small>
              {reasons.length > 0 && <small>{reasons.join(' · ')}</small>}
            </button>)}
        </div>
      </section>
      <section>
        <h3>Нужно собрать · {items.length}</h3>
        <label><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} /> Все незавершённые задания</label>
        <input type="search" placeholder="Найти предмет" value={filter} onChange={e => setFilter(e.target.value)} />
        {warning && <p role="alert">{warning}</p>}
        <div className="plan-scroll">
          {!items.length && <p>В обязательных целях нет указанных предметов.</p>}
          {items.filter(row => row.name.toLowerCase().includes(filter.trim().toLowerCase())).map(row => {
            const id = JSON.stringify([row.id, row.count, row.tasks.map(t => t.id)]);
            return <label key={id} className="plan-item">
              <input type="checkbox" checked={!!marks[id]} onChange={() => toggle(id)} />
              <span>{row.name} {row.foundInRaid && <b> · В рейде</b>}
                {row.examples && <small>Любой из {row.alternatives.length} · {row.examples.join(', ')}…</small>}
                {row.dogTagLevel && <small>Уровень жетона от {row.dogTagLevel}</small>}
                {row.minDurability && <small>Прочность от {row.minDurability}%</small>}
                {row.maxDurability && <small>Прочность до {row.maxDurability}%</small>}
                <small>{row.tasks.map(t => t.name).join(' · ')}</small>
              </span>
              <strong>× {row.count}</strong>
            </label>;
          })}
        </div>
        <p>Отметки списка остаются в этом браузере. Их можно менять независимо от целей заданий.</p>
      </section>
    </div>
  </details>;
}
