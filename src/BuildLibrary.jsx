import { useState } from 'react';
import { checkSnapshot, getLibrary, shareUrl } from './buildLibrary.js';
import './BuildLibrary.css';

export default function BuildLibrary({ storageKey, mode, weapons, modsById, weapon, installed, onOpen }) {
  const [rows, setRows] = useState(() => getLibrary(storageKey));
  const [expanded, setExpanded] = useState(false);
  const [favorites, setFavorites] = useState(false);
  const [editor, setEditor] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [error, setError] = useState('');
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const visible = rows?.filter(row => !favorites || row.favorite) ?? [];

  function persist(next) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setRows(next);
      setEditor(null);
      setDeleting(null);
      setError('');
    } catch {
      setError('Запись не удалась. Проверь доступ и свободное место в браузере.');
    }
  }

  function submit(event) {
    event.preventDefault();
    const name = editor.name.trim();
    if (!name || !rows) return;
    if (editor.id) {
      persist(rows.map(row => row.id === editor.id ? { ...row, name } : row));
    } else {
      setFavorites(false);
      persist([{ id: crypto.randomUUID(), name, favorite: false, build: editor.build }, ...rows]);
    }
  }

  function open(row) {
    const build = checkSnapshot(row.build, weapons, modsById);
    if (!build) return setError('Сборка несовместима с текущей базой. Оригинал сохранён.');
    setError('');
    setUrl('');
    setEditor(null);
    setDeleting(null);
    onOpen(build);
  }

  async function share() {
    setCopied(false);
    setError('');
    let link;
    try {
      link = shareUrl(window.location.href, { weaponId: weapon.id, installed });
      setUrl(link);
    } catch (err) {
      setError(err.message);
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch { /* Ссылку можно выделить вручную. */ }
  }

  return <section className="build-shelf" aria-label="Библиотека сборок">
    <div className="shelf-bar">
      <button type="button" className="shelf-toggle" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>Мои сборки · {rows?.length ?? 0} {expanded ? '−' : '+'}</button>
      <small>{mode.toUpperCase()} / В этом браузере</small>
      <button type="button" disabled={!weapon || !rows} onClick={() => {
        setExpanded(true);
        setDeleting(null);
        setEditor({ name: weapon.shortName || weapon.name, build: { weaponId: weapon.id, installed } });
      }}>Сохранить сборку</button>
      <button type="button" disabled={!weapon} onClick={share}>Поделиться</button>
    </div>
    {url && <div className="shelf-bar shelf-sub">
      <label htmlFor="share-url">{copied ? 'Ссылка скопирована' : 'Ссылка без входа'}</label>
      <input id="share-url" value={url} onFocus={e => e.target.select()} readOnly />
      <button type="button" onClick={() => setUrl('')}>Закрыть</button>
    </div>}
    {(!rows || error) && <p role="alert">{error || 'Локальные сборки не удалось прочитать. Данные оставлены без изменений.'}</p>}
    {expanded && rows && <>
      {editor && <form className="shelf-bar shelf-sub" onSubmit={submit}>
        <input aria-label="Название сборки" maxLength={70} autoFocus required value={editor.name}
          onChange={e => setEditor({ ...editor, name: e.target.value })} />
        <button disabled={!editor.name.trim()}>Записать</button>
        <button type="button" onClick={() => setEditor(null)}>Отмена</button>
      </form>}
      <div className="shelf-bar shelf-sub">
        <button aria-pressed={!favorites} onClick={() => setFavorites(false)}>Все · {rows.length}</button>
        <button aria-pressed={favorites} onClick={() => setFavorites(true)}>★ Избранное · {rows.filter(row => row.favorite).length}</button>
      </div>
      {!visible.length && <p>{favorites ? 'Отметь сборку звездой, чтобы добавить её сюда.' : 'Выбери оружие и сохрани первую сборку.'}</p>}
      {visible.map(row => <div key={row.id} className="shelf-bar shelf-row">
        <button aria-label="В избранное" aria-pressed={row.favorite}
          onClick={() => persist(rows.map(r => r.id === row.id ? { ...r, favorite: !r.favorite } : r))}>
          {row.favorite ? '★' : '☆'}</button>
        <button className="shelf-name" onClick={() => open(row)}>{row.name}</button>
        <small>{weapons.find(w => w.id === row.build.weaponId)?.shortName ?? 'Нет в базе'}</small>
        {deleting === row.id ? <>
          <button onClick={() => persist(rows.filter(r => r.id !== row.id))}>Подтвердить удаление</button>
          <button onClick={() => setDeleting(null)}>Отмена</button>
        </> : <>
          <button onClick={() => { setEditor({ id: row.id, name: row.name }); setDeleting(null); }}>Переименовать</button>
          <button onClick={() => { setEditor(null); setDeleting(row.id); }}>Удалить</button>
        </>}
      </div>)}
    </>}
  </section>;
}
