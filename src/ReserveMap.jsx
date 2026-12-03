import { useEffect, useMemo, useRef, useState } from 'react';
import './ReserveMap.css';

const CATEGORIES = [
  { id: 'spawns', label: 'Спавны', color: '#67b7e8', icon: 'S' },
  { id: 'extracts', label: 'Выходы', color: '#8fca79', icon: 'E' },
  { id: 'bosses', label: 'Боссы', color: '#e47765', icon: 'B' },
  { id: 'locks', label: 'Ключи и двери', color: '#d6ad69', icon: 'K' },
  { id: 'lootContainers', label: 'Контейнеры', color: '#c19ae8', icon: 'C' },
  { id: 'lootLoose', label: 'Предметы', color: '#8e9ba2', icon: 'L' },
  { id: 'switches', label: 'Переключатели', color: '#e4d16e', icon: '!' },
  { id: 'hazards', label: 'Опасности', color: '#e47765', icon: 'H' },
  { id: 'stationaryWeapons', label: 'Стационарное оружие', color: '#d6ad69', icon: 'W' },
];

const ICON_PATHS = {
  spawns: <><circle cx="12" cy="12" r="7" /><path d="M12 2v4M12 18v4M2 12h4M18 12h4" /></>,
  extracts: <><path d="M4 20V4h10v16M14 12h7m-4-3 3 3-3 3" /><path d="M8 8h2M8 12h2" /></>,
  bosses: <><path d="M5 8 7 4l5 2 5-2 2 4-1 9-6 4-6-4z" /><path d="m8 11 2 1m4 0 2-1M10 16h4" /></>,
  locks: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>,
  lootContainers: <><path d="m3 8 9-5 9 5-9 5zM3 8v9l9 5 9-5V8M12 13v9" /></>,
  lootLoose: <><path d="m12 2 9 10-9 10L3 12z" /><circle cx="12" cy="12" r="2" /></>,
  switches: <><path d="M13 2 5 13h6l-1 9 9-12h-6z" /></>,
  hazards: <><path d="M12 3 22 21H2z" /><path d="M12 9v5m0 3h.01" /></>,
  stationaryWeapons: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 1v4m0 14v4M1 12h4m14 0h4" /></>,
};

function MarkerIcon({ type }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none"
      stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round">
      {ICON_PATHS[type]}
    </svg>
  );
}

const INITIAL_FILTERS = Object.fromEntries(
  CATEGORIES.map((item) => [item.id, item.id !== 'lootLoose' && item.id !== 'lootContainers' && item.id !== 'spawns'])
);

function getPosition(item) {
  return item?.position || item?.spawnLocations?.[0]?.position || null;
}

function toMapPosition(position) {
  if (!position) return null;

  // Игровые координаты X/Z переводятся в проценты карты.
  const left = ((position.x + 303) / 592) * 100;
  const top = ((244 - position.z) / 537) * 100;

  if (left < -2 || left > 102 || top < -2 || top > 102) return null;
  return { left: `${left}%`, top: `${top}%` };
}

function buildMarkers(data) {
  const result = [];

  const add = (category, items, getName, getDescription) => {
    (items || []).forEach((item, index) => {
      const position = getPosition(item);
      const coordinates = toMapPosition(position);
      if (!coordinates) return;

      result.push({
        id: `${category}-${index}`,
        category,
        coordinates,
        position,
        name: getName(item, index),
        description: getDescription(item),
        source: item,
      });
    });
  };

  add('spawns', data.spawns, (item, i) => item.zoneName || `Спавн ${i + 1}`,
    (item) => `Стороны: ${(item.sides || []).join(', ') || 'не указаны'}. Категории: ${(item.categories || []).join(', ') || '—'}`);

  add('extracts', data.extracts, (item) => item.name || 'Выход',
    (item) => `Фракция: ${item.faction || 'общий'}. ${item.switch ? 'Требуется переключатель.' : 'Условия активации не указаны.'}`);

  add('locks', data.locks, (item) => item.lockType === 'door' ? 'Закрытая дверь' : 'Замок',
    (item) => `ID ключа: ${item.key || 'не указан'}. ${item.needsPower ? 'Требуется питание.' : ''}`);

  add('lootContainers', data.lootContainers, () => 'Контейнер с лутом',
    (item) => `ID контейнера: ${item.lootContainer || '—'}`);

  add('lootLoose', data.lootLoose, () => 'Точка предмета',
    (item) => `Предметы: ${(item.items || []).join(', ') || '—'}`);

  add('switches', data.switches, (item) => item.name || 'Переключатель',
    (item) => `Тип: ${item.switchType || '—'}. Активирует: ${item.activates || item.door || '—'}`);

  add('hazards', data.hazards, (item) => item.name || 'Опасная зона',
    (item) => `Тип опасности: ${item.hazardType || 'не указан'}`);

  add('stationaryWeapons', data.stationaryWeapons, () => 'Стационарное оружие',
    (item) => `ID оружия: ${item.stationaryWeapon || '—'}`);

  (data.bosses || []).forEach((boss, bossIndex) => {
    (boss.spawnLocations || []).forEach((location, locationIndex) => {
      const position = location.position || location;
      const coordinates = toMapPosition(position);
      if (!coordinates) return;
      result.push({
        id: `boss-${bossIndex}-${locationIndex}`,
        category: 'bosses',
        coordinates,
        position,
        name: boss.mob === 'bossGluhar' ? 'Глухарь' : boss.mob || 'Противник',
        description: `Шанс появления: ${Math.round((boss.spawnChance || 0) * 100)}%.`,
        source: boss,
      });
    });
  });

  return result;
}

export default function ReserveMap() {
  const [data, setData] = useState(null);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [selected, setSelected] = useState(null);
  const [query, setQuery] = useState('');
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const drag = useRef(null);

  useEffect(() => {
    Promise.all([
      fetch(`${import.meta.env.BASE_URL}maps/reserve/data.json`).then((r) => {
        if (!r.ok) throw new Error('Не удалось загрузить игровые данные');
        return r.json();
      }),
      fetch(`${import.meta.env.BASE_URL}maps/reserve/config.json`).then((r) => {
        if (!r.ok) throw new Error('Не удалось загрузить конфигурацию карты');
        return r.json();
      }),
    ])
      .then(([mapData, mapConfig]) => {
        setData(mapData);
        setConfig(mapConfig);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  const markers = useMemo(() => data ? buildMarkers(data) : [], [data]);

  const visibleMarkers = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase('ru');
    return markers.filter((marker) => {
      if (!filters[marker.category]) return false;
      if (!normalizedQuery) return true;
      return `${marker.name} ${marker.description}`.toLocaleLowerCase('ru').includes(normalizedQuery);
    });
  }, [markers, filters, query]);

  const counts = useMemo(() => {
    const result = {};
    CATEGORIES.forEach((category) => {
      result[category.id] = markers.filter((marker) => marker.category === category.id).length;
    });
    return result;
  }, [markers]);

  const onWheel = (event) => {
    event.preventDefault();
    setZoom((current) => Math.min(4, Math.max(0.7, current * (event.deltaY < 0 ? 1.12 : 0.89))));
  };

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    if (event.target.closest('.reserve-marker')) return;

    event.preventDefault();
    drag.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      offsetX: offset.x,
      offsetY: offset.y,
    };

    setDragging(true);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event) => {
    if (!drag.current || drag.current.pointerId !== event.pointerId) return;

    setOffset({
      x: drag.current.offsetX + event.clientX - drag.current.startX,
      y: drag.current.offsetY + event.clientY - drag.current.startY,
    });
  };

  const onPointerUp = (event) => {
    if (!drag.current) return;
    drag.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };
  const resetView = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  if (loading) return <div className="reserve-state">ЗАГРУЖАЕМ КАРТУ РЕЗЕРВА...</div>;
  if (error) return <div className="reserve-state reserve-error">{error}</div>;

  return (
    <section className="reserve-page">
      <div className="reserve-heading">
        <div>
          <div className="reserve-eyebrow">TACTICAL LAB / TARKOV MAPS</div>
          <h1>Резерв <em>Reserve</em></h1>
          <p>Интерактивная карта игровой локации</p>
        </div>
        <div className="reserve-total">
          <strong>{markers.length.toLocaleString('ru-RU')}</strong>
          <span>ОБЪЕКТОВ НА КАРТЕ</span>
        </div>
      </div>

      <div className="reserve-layout">
        <aside className="reserve-sidebar">
          <div className="reserve-side-title">СЛОИ И ФИЛЬТРЫ</div>
          <label className="reserve-search">
            <span>⌕</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск объектов..." />
          </label>

          <div className="reserve-filter-list">
            {CATEGORIES.map((category) => (
              <label className="reserve-filter" key={category.id}>
                <input
                  type="checkbox"
                  checked={filters[category.id]}
                  onChange={(e) => setFilters((old) => ({ ...old, [category.id]: e.target.checked }))}
                />
                <span className="reserve-filter-icon" style={{ '--marker-color': category.color }}><MarkerIcon type={category.id} /></span>
                <span className="reserve-filter-name">{category.label}</span>
                <span className="reserve-filter-count">{counts[category.id] || 0}</span>
              </label>
            ))}
          </div>

          <button className="reserve-reset-filters" onClick={() => setFilters(INITIAL_FILTERS)}>
            Сбросить фильтры
          </button>

          <div className="reserve-side-note">
            <span>ⓘ</span>
            <p>Нажми на маркер, чтобы посмотреть информацию об объекте. Масштабирование — колёсиком мыши, перемещение — перетаскиванием.</p>
          </div>
        </aside>

        <div className="reserve-map-column">
          <div className="reserve-map-toolbar">
            <div className="reserve-layer-label"><span className="reserve-live-dot" /> НАЗЕМНЫЙ УРОВЕНЬ</div>
            <div className="reserve-zoom-controls">
              <button onClick={() => setZoom((z) => Math.min(4, z * 1.2))}>+</button>
              <span>{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((z) => Math.max(0.7, z / 1.2))}>−</button>
              <button onClick={resetView} title="Сбросить масштаб">↺</button>
            </div>
          </div>

          <div
            className={`reserve-map-viewport ${dragging ? 'is-dragging' : ''}`}
            onWheel={onWheel}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <div
              className="reserve-map-stage"
              style={{ left: `calc(50% + ${offset.x}px)`, top: `calc(50% + ${offset.y}px)`, transform: `translate(-50%, -50%) scale(${zoom})` }}
            >
              <img className="reserve-map-image" src={`${import.meta.env.BASE_URL}maps/reserve/reserve.svg`} alt="Карта Резерва" draggable="false" />
              {visibleMarkers.map((marker) => {
                const category = CATEGORIES.find((item) => item.id === marker.category);
                return (
                  <button
                    key={marker.id}
                    className={`reserve-marker ${selected?.id === marker.id ? 'selected' : ''}`}
                    style={{
                      left: marker.coordinates.left,
                      top: marker.coordinates.top,
                      '--marker-color': category?.color || '#fff',
                    }}
                    title={marker.name}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelected(marker);
                    }}
                  >
                    <MarkerIcon type={marker.category} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="reserve-map-footer">
            <span>КАРТА: RESERVE</span>
            <span>ПОКАЗАНО: {visibleMarkers.length.toLocaleString('ru-RU')} / {markers.length.toLocaleString('ru-RU')}</span>
            <span>АВТОР ОСНОВЫ: {config?.author || 'Tarkov.dev'}</span>
          </div>
        </div>

        <aside className="reserve-details">
          <div className="reserve-side-title">ИНФОРМАЦИЯ</div>
          {selected ? (
            <>
              <div className="reserve-detail-category">
                {CATEGORIES.find((item) => item.id === selected.category)?.label}
              </div>
              <h3>{selected.name}</h3>
              <p>{selected.description}</p>
              <div className="reserve-detail-coords">
                <span>КООРДИНАТЫ</span>
                <strong>X: {selected.position.x?.toFixed?.(2) ?? '—'}</strong>
                <strong>Y: {selected.position.y?.toFixed?.(2) ?? '—'}</strong>
                <strong>Z: {selected.position.z?.toFixed?.(2) ?? '—'}</strong>
              </div>
              <button className="reserve-reset-filters" onClick={() => setSelected(null)}>Закрыть карточку</button>
            </>
          ) : (
            <div className="reserve-empty-detail">
              <span>⌖</span>
              <strong>Объект не выбран</strong>
              <p>Выбери маркер на карте, чтобы увидеть его описание и координаты.</p>
            </div>
          )}
          <div className="reserve-layer-coming">
            <span>СЛЕДУЮЩИЙ ЭТАП</span>
            <p>Переключение этажей, бункеры и подробные карточки ключей и предметов.</p>
          </div>
        </aside>
      </div>
    </section>
  );
}

