import { useState } from 'react';
import { supabase } from './supabase';
import './QuestImport.css';

function parseCsv(text) {
  const rows = []; let row = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); if (row.some((x) => x.trim())) rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  row.push(cell.replace(/\r$/, '')); if (row.some((x) => x.trim())) rows.push(row);
  if (rows.length < 2) throw new Error('В CSV должны быть заголовки и хотя бы одна строка данных.');
  const headers = rows.shift().map((x) => x.trim().toLowerCase());
  const records = rows.map((cells) => Object.fromEntries(headers.map((h, i) => [h, cells[i] ?? ''])));
  const grouped = new Map();
  records.forEach((r, index) => {
    const name = r.name || r.title;
    if (!name) return;
    const key = r.id || name;
    if (!grouped.has(key)) grouped.set(key, { id: r.id || undefined, name, trader: r.trader || 'Не указан', map: r.map || 'Любая локация', level: Number(r.level) || 0, experience: Number(r.experience) || 0, wikiLink: r.wikilink || r.wiki || '', kappa: /^(1|true|да|yes)$/i.test(r.kappa || ''), lightkeeper: /^(1|true|да|yes)$/i.test(r.lightkeeper || ''), requirements: [], objectives: [], startRewards: { items: [], traderStanding: [] }, finishRewards: { items: [], traderStanding: [] } });
    const quest = grouped.get(key);
    if (r.description || r.objective) quest.objectives.push({ id: `csv-objective-${index + 1}`, description: r.description || r.objective, type: r.type || 'taskStatus', optional: /^(1|true|да|yes)$/i.test(r.optional || ''), maps: (r.maps || r.map || '').split(/[;|]/).map((x) => x.trim()).filter(Boolean), items: [] });
    if (r.requirements) quest.requirements.push(...r.requirements.split(/[;|]/).map((x) => x.trim()).filter(Boolean));
  });
  return [...grouped.values()];
}

function normalizeJson(data) {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.tasks)) return data.tasks;
  if (Array.isArray(data?.quests)) return data.quests;
  throw new Error('JSON должен содержать массив заданий или поле tasks с массивом заданий.');
}

export default function QuestImport({ mode, userId, onClose, onImported }) {
  const [file, setFile] = useState(null);
  const [quests, setQuests] = useState([]);
  const [guides, setGuides] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  async function readFile(selected) {
    setFile(selected); setError(''); setResult(''); setQuests([]); setGuides({});
    if (!selected) return;
    try {
      const text = await selected.text();
      let imported;
      if (selected.name.toLowerCase().endsWith('.csv')) imported = parseCsv(text);
      else {
        const parsed = JSON.parse(text);
        imported = normalizeJson(parsed);
        setGuides(parsed?.guides?.quests || parsed?.guide_data || {});
      }
      if (!imported.length) throw new Error('В файле не найдено ни одного задания.');
      const normalized = imported.map((q, index) => {
        if (!q || typeof q !== 'object' || !String(q.name || '').trim()) throw new Error(`У задания №${index + 1} отсутствует название.`);
        const objectives = Array.isArray(q.objectives) ? q.objectives : [];
        return { ...q, id: String(q.id || `import-${crypto.randomUUID()}-${index}`), name: String(q.name).trim(), trader: q.trader || 'Не указан', map: q.map || 'Любая локация', level: Number(q.level) || 0, experience: Number(q.experience) || 0, requirements: Array.isArray(q.requirements) ? q.requirements : [], objectives: objectives.map((o, i) => ({ id: o.id || `objective-${i + 1}`, description: String(o.description || ''), type: o.type || 'taskStatus', optional: Boolean(o.optional), maps: Array.isArray(o.maps) ? o.maps : [], items: Array.isArray(o.items) ? o.items : [] })), startRewards: q.startRewards || { items: [], traderStanding: [] }, finishRewards: q.finishRewards || { items: [], traderStanding: [] } };
      });
      setQuests(normalized);
    } catch (e) { setError(e.message || 'Не удалось прочитать файл.'); }
  }

  async function importNow() {
    if (!supabase) { setError('Supabase не настроен.'); return; }
    if (!quests.length) return;
    if (!window.confirm(`Импортировать ${quests.length} квестов в базу ${mode.toUpperCase()}? Существующие задания с такими же ID будут обновлены.`)) return;
    setBusy(true); setError(''); setResult('');
    try {
      const rows = quests.map((quest) => ({ id: quest.id, mode, quest_data: quest, guide_data: guides[quest.id] || {}, is_deleted: false, created_by: userId, updated_at: new Date().toISOString() }));
      for (let i = 0; i < rows.length; i += 100) {
        const { error: saveError } = await supabase.from('quests').upsert(rows.slice(i, i + 100), { onConflict: 'mode,id' });
        if (saveError) throw saveError;
      }
      setResult(`Успешно импортировано: ${rows.length}.`);
      onImported();
    } catch (e) { setError(e.message || 'Ошибка импорта.'); }
    finally { setBusy(false); }
  }

  return <div className="qi-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}><section className="qi-modal" role="dialog" aria-modal="true"><header><div><span>TACTICAL LAB / ADMIN</span><h2>ИМПОРТ КВЕСТОВ</h2><p>Импорт в общую базу {mode.toUpperCase()}</p></div><button onClick={onClose} disabled={busy}>×</button></header><div className="qi-content"><p>Выбери JSON-файл с массивом заданий (или объектом <b>tasks</b>) либо CSV-таблицу. Поддерживаются файлы исходного формата Tactical Lab.</p><label className="qi-file">Выбрать файл<input type="file" accept=".json,.csv,application/json,text/csv" onChange={(e) => readFile(e.target.files?.[0])} /></label>{file && <div className="qi-filename">{file.name}</div>}{quests.length > 0 && <><div className="qi-summary"><strong>Найдено заданий: {quests.length}</strong><span>Режим назначения: {mode.toUpperCase()}</span></div><div className="qi-preview">{quests.slice(0, 8).map((q, i) => <div key={q.id}><b>{i + 1}. {q.name}</b><small>{q.trader} · {q.map} · целей: {q.objectives.length}</small></div>)}{quests.length > 8 && <small>И ещё {quests.length - 8} заданий…</small>}</div><p className="qi-note">Импорт не удаляет остальные задания. Если ID уже существует в выбранном режиме, запись будет обновлена. PvP и PvE остаются независимыми.</p></>}{error && <div className="qi-error">{error}</div>}{result && <div className="qi-success">{result}</div>}</div><footer><button className="qi-cancel" onClick={onClose} disabled={busy}>Закрыть</button><button className="qi-import" onClick={importNow} disabled={!quests.length || busy}>{busy ? 'ИМПОРТ…' : `ИМПОРТИРОВАТЬ ${quests.length || ''}`}</button></footer></section></div>;
}
