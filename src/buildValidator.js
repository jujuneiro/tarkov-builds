export const getSlots = (item) => item?.properties?.slots || [];

export const getSlotKey = (path, slot) =>
  `${path}/${slot.nameId || slot.id}`;

export function hasConflict(first, second) {
  return (
    (first?.conflictingItems ?? []).some((entry) => entry.id === second.id) ||
    (second?.conflictingItems ?? []).some((entry) => entry.id === first.id)
  );
}

export function isPistolGripSlot(slot) {
  const text = `${slot.nameId || ''} ${slot.name || ''}`;
  return /pistol.?grip|пистолетн.*рукоят/i.test(text);
}

function createLookup(modsById) {
  if (modsById instanceof Map) return modsById;

  return new Map(
    (Array.isArray(modsById) ? modsById : [])
      .filter((mod) => mod?.id)
      .map((mod) => [mod.id, mod])
  );
}

export function validateBuild(weapon, installed = {}, modsById = new Map()) {
  const errors = [];
  const compatibilityErrors = [];
  const usabilityErrors = [];
  const visitedKeys = new Set();
  const selectedMods = [];
  const lookup = createLookup(modsById);
  const installation = installed && typeof installed === 'object'
    ? installed
    : {};

  if (!weapon?.id) {
    return {
      valid: false,
      compatible: false,
      usable: false,
      errors: ['Не выбрано оружие.'],
      compatibilityErrors: ['Не выбрано оружие.'],
      usabilityErrors: [],
      installedCount: 0,
    };
  }

  function addCompatibilityError(message) {
    compatibilityErrors.push(message);
    errors.push(message);
  }

  function addUsabilityError(message) {
    usabilityErrors.push(message);
    errors.push(message);
  }

  function walk(owner, path = '', depth = 0) {
    if (depth > 20) {
      addCompatibilityError(
        `Превышена допустимая глубина вложенности модулей: ${path}.`
      );
      return;
    }

    for (const slot of getSlots(owner)) {
      const key = getSlotKey(path, slot);
      const modId = installation[key];

      if (isPistolGripSlot(slot) && !modId) {
        addUsabilityError(
          `Не установлена пистолетная рукоятка: ${slot.nameId || slot.name}.`
        );
      }

      if (!modId) continue;

      if (visitedKeys.has(key)) {
        addCompatibilityError(`Повторный путь установки: ${key}.`);
        continue;
      }

      visitedKeys.add(key);

      const mod = lookup.get(modId);

      if (!mod) {
        addCompatibilityError(`Модуль ${modId} не найден в базе данных.`);
        continue;
      }

      const allowedIds = new Set(
        (slot.filters?.allowedItems || []).map((item) => item.id)
      );

      if (!allowedIds.has(modId)) {
        addCompatibilityError(
          `Модуль "${mod.name}" не разрешён в слоте ${slot.nameId || slot.name}.`
        );
        continue;
      }

      selectedMods.push(mod);
      walk(mod, key, depth + 1);
    }
  }

  walk(weapon);

  for (const key of Object.keys(installation)) {
    if (installation[key] && !visitedKeys.has(key)) {
      addCompatibilityError(`Неизвестный путь установки: ${key}.`);
    }
  }

  for (const mod of selectedMods) {
    if (hasConflict(mod, weapon)) {
      addCompatibilityError(`Модуль "${mod.name}" конфликтует с оружием.`);
    }
  }

  for (let i = 0; i < selectedMods.length; i++) {
    for (let j = i + 1; j < selectedMods.length; j++) {
      if (hasConflict(selectedMods[i], selectedMods[j])) {
        addCompatibilityError(
          `Конфликт модулей: "${selectedMods[i].name}" и "${selectedMods[j].name}".`
        );
      }
    }
  }

  const compatible = compatibilityErrors.length === 0;
  const usable = usabilityErrors.length === 0;

  return {
    valid: compatible && usable,
    compatible,
    usable,
    errors,
    compatibilityErrors,
    usabilityErrors,
    installedCount: selectedMods.length,
  };
}

export function replaceSlot(installed, path, id) {
  const next = Object.fromEntries(Object.entries(installed)
    .filter(([key]) => key !== path && !key.startsWith(path + '/')));
  if (id) next[path] = id;
  return next;
}

export function compatibleOptions(weapon, installed, slot, path, modsById) {
  const remaining = Object.values(replaceSlot(installed, path, null))
    .map((id) => modsById.get(id)).filter(Boolean);
  return (slot.filters?.allowedItems ?? [])
    .map(({ id }) => modsById.get(id))
    .filter((mod) => mod && !hasConflict(mod, weapon) &&
      !remaining.some((other) => hasConflict(mod, other)));
}
