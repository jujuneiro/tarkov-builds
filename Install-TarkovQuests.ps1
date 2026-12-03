$ErrorActionPreference = 'Stop'
$Project = (Get-Location).Path
if (!(Test-Path (Join-Path $Project 'src\App.jsx'))) { throw 'Запусти скрипт из корня tarkov-builds.' }
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $Project ".backup-quests-$stamp"
New-Item -ItemType Directory -Force -Path $backup | Out-Null
Copy-Item (Join-Path $Project 'src\App.jsx') (Join-Path $backup 'App.jsx')
$created = @()
function Write-Utf8($Path, $Content) {
  $dir = Split-Path -Parent $Path
  if (!(Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }
  [System.IO.File]::WriteAllText($Path, $Content, [System.Text.UTF8Encoding]::new($false))
}
try {
$updater = @'
const fs = await import('node:fs/promises');
async function getJson(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r.json(); }
const body = x => x?.data ?? x ?? {};
const list = (x, key) => { const v = body(x)?.[key] ?? body(x); return Array.isArray(v) ? v : Object.values(v ?? {}); };
const dict = x => body(x);
const localize = (v, d) => typeof v === 'string' ? (d[v] ?? v) : v;
const index = (xs, d) => new Map(xs.map(x => [x.id, localize(x.name ?? x.shortName ?? x.id, d)]));
const [itemBase, itemRu] = await Promise.all([getJson('https://json.tarkov.dev/regular/items'), getJson('https://json.tarkov.dev/regular/items_ru')]);
const itemNames = index(list(itemBase, 'items'), dict(itemRu));
for (const mode of ['regular', 'pve']) {
  console.log(`Загрузка ${mode}...`);
  const [base, ru, tb, traderRu, mb, mr] = await Promise.all([
    getJson(`https://json.tarkov.dev/${mode}/tasks`), getJson(`https://json.tarkov.dev/${mode}/tasks_ru`),
    getJson(`https://json.tarkov.dev/${mode}/traders`), getJson(`https://json.tarkov.dev/${mode}/traders_ru`),
    getJson(`https://json.tarkov.dev/${mode}/maps`), getJson(`https://json.tarkov.dev/${mode}/maps_ru`)
  ]);
  const d = dict(ru), traders = index(list(tb, 'traders'), dict(traderRu)), maps = index(list(mb, 'maps'), dict(mr));
  const raw = list(base, 'tasks'), names = new Map(raw.map(q => [q.id, localize(q.name, d)]));
  const tasks = raw.map(q => {
    const objectives = (q.objectives ?? []).map(o => ({
      id: o.id, description: localize(o.description, d), type: o.type ?? '', optional: !!o.optional,
      maps: (o.maps ?? []).map(m => typeof m === 'string' ? maps.get(m) ?? m : maps.get(m.id) ?? localize(m.name, d) ?? m.id),
      items: (o.items ?? []).map(i => ({ name: itemNames.get(i.item ?? i.id) ?? i.name ?? i.item ?? 'Предмет', count: i.count ?? i.quantity ?? 1, foundInRaid: !!(i.foundInRaid ?? i.foundInRaidRequired) }))
    }));
    const rewards = r => ({
      items: (r?.items ?? []).map(i => ({ name: itemNames.get(i.item) ?? i.item, count: i.count ?? 1 })),
      traderStanding: (r?.traderStanding ?? []).map(i => ({ trader: traders.get(i.trader) ?? 'Торговец', standing: i.standing })),
      traderUnlock: (r?.traderUnlock ?? []).length, offerUnlock: (r?.offerUnlock ?? []).length,
      craftUnlock: (r?.craftUnlock ?? []).length, achievement: (r?.achievement ?? []).length,
      skillLevelReward: (r?.skillLevelReward ?? []).length
    });
    return {
      id: q.id, name: localize(q.name, d), trader: traders.get(q.trader) ?? 'Неизвестный торговец',
      map: maps.get(q.map) ?? (q.map ? 'Локация не указана' : 'Любая локация'), level: q.minPlayerLevel ?? 1,
      experience: q.experience ?? 0, kappa: !!q.kappaRequired, lightkeeper: !!q.lightkeeperRequired,
      wikiLink: q.wikiLink ?? '', objectives,
      requirements: (q.taskRequirements ?? []).map(r => names.get(r.task ?? r.id ?? r) ?? String(r.task ?? r.id ?? r)),
      startRewards: rewards(q.startRewards), finishRewards: rewards(q.finishRewards)
    };
  });
  tasks.sort((a,b) => a.level-b.level || a.trader.localeCompare(b.trader,'ru') || a.name.localeCompare(b.name,'ru'));
  const modeName = mode === 'regular' ? 'pvp' : 'pve';
  await fs.mkdir('public/data', {recursive:true});
  await fs.writeFile(`public/data/quests-${modeName}.json`, JSON.stringify({mode:modeName, updatedAt:new Date().toISOString(), tasks}));
  console.log(`Сохранено ${tasks.length} заданий (${modeName}).`);
}
'@
Write-Utf8 (Join-Path $Project 'scripts\update-quests.mjs') $updater
$created += (Join-Path $Project 'scripts\update-quests.mjs')
$component = @'
import { useEffect, useMemo, useState } from 'react';
import './Quests.css';
const DATA = `${import.meta.env.BASE_URL}data/`;
const progressKey = mode => `tactical-lab-quests-${mode}`;
function readProgress(mode) { try { return JSON.parse(localStorage.getItem(progressKey(mode))) ?? {completed:[]}; } catch { return {completed:[]}; } }
function rewardLines(r) {
  if (!r) return [];
  const out = (r.items ?? []).map(x => `${x.name}${x.count > 1 ? ` × ${x.count}` : ''}`);
  (r.traderStanding ?? []).forEach(x => out.push(`${x.trader}: ${x.standing > 0 ? '+' : ''}${x.standing} репутации`));
  [['traderUnlock','Открытие торговца'],['offerUnlock','Открытие предмета'],['craftUnlock','Открытие крафта'],['achievement','Достижение'],['skillLevelReward','Навык']].forEach(([k,n]) => { if (r[k]) out.push(`${n}: ${r[k]}`); });
  return out;
}
export default function Quests() {
  const [mode,setMode] = useState('pvp'), [tasks,setTasks] = useState([]), [loading,setLoading] = useState(true), [error,setError] = useState('');
  const [query,setQuery] = useState(''), [trader,setTrader] = useState('all'), [map,setMap] = useState('all'), [status,setStatus] = useState('all');
  const [selectedId,setSelectedId] = useState(''), [progress,setProgress] = useState(() => readProgress('pvp'));
  useEffect(() => { setProgress(readProgress(mode)); setQuery(''); setTrader('all'); setMap('all'); setStatus('all'); }, [mode]);
  useEffect(() => { let alive = true; setLoading(true); setError(''); fetch(`${DATA}quests-${mode}.json`).then(r => {if(!r.ok) throw new Error('Файлы заданий не найдены. Выполни node scripts/update-quests.mjs'); return r.json();}).then(d => {if(!alive)return; setTasks(d.tasks ?? []); setSelectedId(d.tasks?.[0]?.id ?? ''); setLoading(false);}).catch(e => {if(alive){setError(e.message);setLoading(false);}}); return () => {alive=false;}; }, [mode]);
  const completed = progress.completed ?? [];
  const traders = useMemo(() => [...new Set(tasks.map(x=>x.trader))].sort((a,b)=>a.localeCompare(b,'ru')),[tasks]);
  const maps = useMemo(() => [...new Set(tasks.map(x=>x.map))].sort((a,b)=>a.localeCompare(b,'ru')),[tasks]);
  const filtered = useMemo(() => tasks.filter(t => {const done=completed.includes(t.id), text=`${t.name} ${t.trader} ${t.map} ${t.objectives.map(o=>o.description).join(' ')}`.toLowerCase(); return (!query||text.includes(query.toLowerCase()))&&(trader==='all'||t.trader===trader)&&(map==='all'||t.map===map)&&(status==='all'||(status==='done'?done:!done));}),[tasks,completed,query,trader,map,status]);
  const selected = tasks.find(t=>t.id===selectedId) ?? filtered[0] ?? null, percent = tasks.length ? Math.round(completed.length/tasks.length*100) : 0;
  function toggle(id) { setProgress(current => {const ids=current.completed??[], next=ids.includes(id)?ids.filter(x=>x!==id):[...ids,id], value={completed:next}; localStorage.setItem(progressKey(mode),JSON.stringify(value)); return value;}); }
  return <section className="quests-page">
    <div className="quests-heading"><div><div className="quests-kicker">TACTICAL LAB / PROGRESSION</div><h1>ЗАДАНИЯ</h1><p>Отслеживай прохождение Escape from Tarkov</p></div><div className="quests-mode-switch"><button className={mode==='pvp'?'active':''} onClick={()=>setMode('pvp')}>PVP</button><button className={mode==='pve'?'active':''} onClick={()=>setMode('pve')}>PVE</button></div></div>
    <div className="quests-overview"><div className="quest-stat"><span>ВСЕГО ЗАДАНИЙ</span><strong>{tasks.length}</strong></div><div className="quest-stat"><span>ВЫПОЛНЕНО</span><strong>{completed.length}</strong></div><div className="quest-stat quest-progress-stat"><span>ОБЩИЙ ПРОГРЕСС</span><strong>{percent}%</strong><div className="quest-progress-track"><i style={{width:`${percent}%`}}/></div></div></div>
    {loading&&<div className="quests-message">Загружаю задания...</div>}{error&&<div className="quests-message quests-error">{error}</div>}
    {!loading&&!error&&<div className="quests-layout"><aside className="quests-list-panel"><div className="quests-search"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Поиск задания..."/></div><div className="quests-filters"><select value={trader} onChange={e=>setTrader(e.target.value)}><option value="all">Все торговцы</option>{traders.map(x=><option key={x}>{x}</option>)}</select><select value={map} onChange={e=>setMap(e.target.value)}><option value="all">Все локации</option>{maps.map(x=><option key={x}>{x}</option>)}</select><select value={status} onChange={e=>setStatus(e.target.value)}><option value="all">Все статусы</option><option value="active">Не выполнено</option><option value="done">Выполнено</option></select></div><div className="quests-list-caption">{filtered.length} ЗАДАНИЙ</div><div className="quests-list">{filtered.map(t=><button key={t.id} className={`quest-row ${selected?.id===t.id?'selected':''} ${completed.includes(t.id)?'completed':''}`} onClick={()=>setSelectedId(t.id)}><span className="quest-row-check">{completed.includes(t.id)?'✓':''}</span><span className="quest-row-main"><strong>{t.name}</strong><small>{t.trader} · {t.map}</small></span><span className="quest-row-level">{t.level}</span></button>)}{!filtered.length&&<div className="quests-empty">Ничего не найдено</div>}</div></aside>
    <article className="quest-detail-panel">{selected?<><div className="quest-detail-top"><div><div className="quest-detail-meta">{selected.trader} · {selected.map}</div><h2>{selected.name}</h2><div className="quest-tags"><span>УРОВЕНЬ {selected.level}+</span>{selected.kappa&&<span className="gold">КЕЙПА</span>}{selected.lightkeeper&&<span>СВЕТОНОСЕЦ</span>}<span>{selected.experience.toLocaleString('ru-RU')} EXP</span></div></div><button className={`quest-complete-button ${completed.includes(selected.id)?'is-done':''}`} onClick={()=>toggle(selected.id)}>{completed.includes(selected.id)?'✓ ВЫПОЛНЕНО':'ОТМЕТИТЬ ВЫПОЛНЕННЫМ'}</button></div>
    <section className="quest-detail-section"><h3>ЦЕЛИ ЗАДАНИЯ <span>{selected.objectives.length}</span></h3><div className="quest-objectives">{selected.objectives.map((o,i)=><div className="quest-objective" key={o.id??i}><span className="objective-index">{String(i+1).padStart(2,'0')}</span><div><p>{o.description}</p>{o.optional&&<small>Дополнительная цель</small>}{o.items?.length>0&&<small>{o.items.map(x=>`${x.name} × ${x.count}`).join(', ')}</small>}</div><span className="objective-type">{o.type}</span></div>)}</div></section>
    {selected.requirements.length>0&&<section className="quest-detail-section"><h3>УСЛОВИЯ ОТКРЫТИЯ</h3><ul className="quest-plain-list">{selected.requirements.map((x,i)=><li key={i}>{x}</li>)}</ul></section>}
    <section className="quest-detail-section"><h3>НАГРАДЫ ЗА ВЫПОЛНЕНИЕ</h3>{rewardLines(selected.finishRewards).length?<ul className="quest-plain-list">{rewardLines(selected.finishRewards).map((x,i)=><li key={i}>{x}</li>)}</ul>:<p className="quest-muted">Награды не указаны.</p>}</section>
    {selected.wikiLink&&<a className="quest-wiki-link" href={selected.wikiLink} target="_blank" rel="noreferrer">ОТКРЫТЬ СТРАНИЦУ ЗАДАНИЯ ↗</a>}</>:<div className="quests-empty">Выбери задание из списка</div>}</article></div>}
  </section>;
}
'@
Write-Utf8 (Join-Path $Project 'src\Quests.jsx') $component
$created += (Join-Path $Project 'src\Quests.jsx')
$css = @'
.quests-page{width:100%;color:#e7e9e5}.quests-heading{display:flex;align-items:flex-end;justify-content:space-between;gap:24px;margin-bottom:22px}.quests-kicker{font:600 11px 'Barlow Condensed',sans-serif;letter-spacing:2px;color:#c5a66b}.quests-heading h1{font:700 34px 'Barlow Condensed',sans-serif;margin:4px 0}.quests-heading p{margin:0;color:#829094;font-size:13px}.quests-mode-switch{display:flex;padding:4px;background:#111719;border:1px solid #303a3d;border-radius:7px;gap:4px}.quests-mode-switch button{border:0;background:transparent;color:#829094;padding:10px 24px;font:700 13px 'Barlow Condensed',sans-serif;cursor:pointer;border-radius:4px}.quests-mode-switch button.active{background:#c5a66b;color:#111719}.quests-overview{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:18px}.quest-stat{background:#151a1d;border:1px solid #303a3d;border-radius:6px;padding:14px 16px;min-height:76px}.quest-stat span{display:block;color:#829094;font:600 10px 'Barlow Condensed',sans-serif;letter-spacing:1.5px}.quest-stat strong{display:block;font:700 25px 'Barlow Condensed',sans-serif;margin-top:3px}.quest-progress-track{height:4px;background:#303a3d;border-radius:4px;margin-top:7px;overflow:hidden}.quest-progress-track i{display:block;height:100%;background:#c5a66b}.quests-layout{display:grid;grid-template-columns:minmax(290px,370px) minmax(0,1fr);gap:14px;align-items:start}.quests-list-panel,.quest-detail-panel{background:#151a1d;border:1px solid #303a3d;border-radius:6px;min-width:0}.quests-search{padding:12px;border-bottom:1px solid #303a3d}.quests-search input,.quests-filters select{width:100%;background:#0f1416;border:1px solid #303a3d;color:#e7e9e5;border-radius:4px;padding:10px;font:13px Inter,sans-serif;outline:none}.quests-filters{display:grid;gap:7px;padding:12px}.quests-filters select{padding:8px;color:#b9c0be}.quests-list-caption{padding:10px 13px;color:#829094;font:600 10px 'Barlow Condensed',sans-serif;letter-spacing:1.4px;border-block:1px solid #303a3d}.quests-list{max-height:690px;overflow:auto}.quest-row{width:100%;display:flex;align-items:center;gap:10px;text-align:left;background:transparent;border:0;border-bottom:1px solid #252e31;padding:11px 12px;color:#e7e9e5;cursor:pointer}.quest-row:hover,.quest-row.selected{background:#20282b}.quest-row.selected{box-shadow:inset 2px 0 #c5a66b}.quest-row.completed strong{text-decoration:line-through;color:#829094}.quest-row-check{width:17px;height:17px;flex:0 0 17px;border:1px solid #596568;border-radius:3px;color:#c5a66b;text-align:center;font-size:12px;line-height:15px}.quest-row-main{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}.quest-row-main strong{font-size:12px;font-weight:600;line-height:1.35}.quest-row-main small{font-size:10px;color:#829094;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.quest-row-level{font:600 12px 'Barlow Condensed',sans-serif;color:#c5a66b}.quest-detail-panel{padding:22px}.quest-detail-top{display:flex;justify-content:space-between;align-items:flex-start;gap:18px;padding-bottom:20px;border-bottom:1px solid #303a3d}.quest-detail-meta{font-size:11px;color:#c5a66b}.quest-detail-top h2{font:700 27px 'Barlow Condensed',sans-serif;margin:7px 0 10px}.quest-tags{display:flex;flex-wrap:wrap;gap:6px}.quest-tags span{font:600 9px 'Barlow Condensed',sans-serif;color:#aab2b0;border:1px solid #3a4548;border-radius:3px;padding:4px 6px}.quest-tags span.gold{color:#dfc28a;border-color:#806b48}.quest-complete-button{flex:0 0 auto;background:transparent;border:1px solid #806b48;color:#dfc28a;border-radius:4px;padding:10px 12px;font:700 10px 'Barlow Condensed',sans-serif;cursor:pointer}.quest-complete-button.is-done{background:#253029;border-color:#526b55;color:#a7c4a8}.quest-detail-section{padding:18px 0;border-bottom:1px solid #303a3d}.quest-detail-section h3{font:700 13px 'Barlow Condensed',sans-serif;letter-spacing:1.2px;margin:0 0 12px}.quest-detail-section h3 span{color:#829094;margin-left:5px}.quest-objectives{display:grid;gap:8px}.quest-objective{display:flex;align-items:flex-start;gap:12px;background:#1b2225;border:1px solid #303a3d;border-radius:4px;padding:11px}.objective-index{font:700 13px 'Barlow Condensed',sans-serif;color:#c5a66b}.quest-objective p{margin:0;font-size:12px;line-height:1.5}.quest-objective small{display:block;color:#829094;font-size:10px;margin-top:5px}.objective-type{margin-left:auto;color:#687679;font:10px 'Barlow Condensed',sans-serif;text-transform:uppercase}.quest-plain-list{margin:0;padding-left:17px;color:#c2c9c6;font-size:12px;line-height:1.8}.quest-muted,.quests-empty,.quests-message{color:#829094;font-size:12px;padding:20px}.quest-wiki-link{display:inline-block;margin-top:17px;color:#dfc28a;text-decoration:none;font:700 11px 'Barlow Condensed',sans-serif}.quests-error{color:#e0a09a;background:#211a19;border:1px solid #583b37;border-radius:5px}@media(max-width:900px){.quests-layout{grid-template-columns:1fr}.quests-list{max-height:420px}.quest-detail-top{flex-direction:column}.quest-complete-button{width:100%}}@media(max-width:600px){.quests-heading{align-items:flex-start;flex-direction:column}.quests-mode-switch{width:100%}.quests-mode-switch button{flex:1}.quests-overview{grid-template-columns:1fr 1fr}.quest-progress-stat{grid-column:1/-1}.quest-detail-panel{padding:15px}.quest-detail-top h2{font-size:23px}}
'@
Write-Utf8 (Join-Path $Project 'src\Quests.css') $css
$created += (Join-Path $Project 'src\Quests.css')
$appPath = Join-Path $Project 'src\App.jsx'
$app = [System.IO.File]::ReadAllText($appPath, [System.Text.Encoding]::UTF8)
if ($app -notmatch 'import\s+Quests\s+from\s+[''"]\./Quests[''"]') {
  if (!$app.Contains("import './App.css';")) { throw "Не найден import './App.css' в App.jsx." }
  $app = $app.Replace("import './App.css';", "import Quests from './Quests';`r`nimport './App.css';")
}
$navNeedle = '>КОНСТРУКТОР</button>'
if (!$app.Contains($navNeedle)) { throw 'Не найдена кнопка КОНСТРУКТОР в навигации.' }
$app = $app.Replace($navNeedle, ">КОНСТРУКТОР</button>`r`n            <button className={activePage === 'quests' ? 'active' : ''} onClick={() => setActivePage('quests')}>КВЕСТЫ</button>")
$pattern = '(\s*)\)\s*:\s*null\}\s*(</main>)'
$all = [regex]::Matches($app, $pattern)
if ($all.Count -eq 0) { throw 'Не найден блок переключения страниц перед </main>.' }
$m = $all[$all.Count - 1]
$replacement = $m.Groups[1].Value + ") : activePage === 'quests' ? <Quests /> : null}" + $m.Groups[2].Value
$app = $app.Substring(0,$m.Index) + $replacement + $app.Substring($m.Index+$m.Length)
Write-Utf8 $appPath $app
Write-Host 'Загружаю данные квестов и переводы...' -ForegroundColor Cyan
& node (Join-Path $Project 'scripts\update-quests.mjs')
if ($LASTEXITCODE -ne 0) { throw 'Загрузка данных не удалась.' }
Write-Host 'Проверяю production-сборку...' -ForegroundColor Cyan
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Сборка не прошла.' }
Write-Host "Готово! Резервная копия App.jsx: $backup" -ForegroundColor Green
Write-Host 'Для обновления квестов: node scripts/update-quests.mjs'
}
catch {
  Write-Host "Ошибка: $($_.Exception.Message)" -ForegroundColor Red
  if (Test-Path (Join-Path $backup 'App.jsx')) { Copy-Item (Join-Path $backup 'App.jsx') (Join-Path $Project 'src\App.jsx') -Force }
  foreach ($f in $created) { if (Test-Path $f) { Remove-Item $f -Force } }
  foreach ($f in @('public\data\quests-pvp.json','public\data\quests-pve.json')) { $p=Join-Path $Project $f; if(Test-Path $p){Remove-Item $p -Force} }
  throw
}
