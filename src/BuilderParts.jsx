import { useState } from 'react';
import { compatibleOptions, getSlotKey } from './buildValidator.js';

export function ItemImage(props) {
  return <ImageSources key={props.item?.id} {...props} />;
}

function ImageSources({ item, preset, variant = 'icon', className = '' }) {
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
  // Keep the preferred preset online. If its CDN fails, try the local base image immediately.
  if (navigator.onLine && preset?.baseItem === item?.id) {
    sources.unshift(variant === 'large' ? preset.image512pxLink : preset.iconLink);
  }
  const available = [...new Set(sources.filter((url) => typeof url === 'string' && url.trim()))];
  const [sourceIndex, setSourceIndex] = useState(0);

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

export function Metric({ label, value, unit = '', icon, tone = '' }) {
  return (
    <div className={`metric-card ${tone}`}>
      <div className="metric-top"><span className="metric-icon">{icon}</span><span>{label}</span></div>
      <div className="metric-value">{value ?? '—'}<small>{unit}</small></div>
    </div>
  );
}

export function SlotList({ owner, path, ctx }) {
  const { modsById, installed, weapon, setMod, openSlot, setOpenSlot } = ctx;
  const [filter, setFilter] = useState('');
  const slots = owner.properties?.slots || [];

  if (!slots.length) return null;

  return (
    <div className={`slot-list ${path ? 'slot-list-nested' : ''}`}>
      {slots.map((slot) => {
        const key = getSlotKey(path, slot);
        const currentId = installed[key] || '';
        const current = currentId ? modsById.get(currentId) : null;
        const options = compatibleOptions(weapon, installed, slot, key, modsById)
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
