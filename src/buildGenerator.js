import { getSlots, getSlotKey, hasConflict, isPistolGripSlot, validateBuild } from './buildValidator.js';

function shuffle(items, random) {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

export function generateBuild(weapon, modsById, options = {}) {
  const {
    random = Math.random,
    optionalSlotChance = 0.65,
    maxDepth = 20,
  } = options;

  const lookup = modsById instanceof Map
    ? modsById
    : new Map(
      (Array.isArray(modsById) ? modsById : [])
        .filter((mod) => mod?.id)
        .map((mod) => [mod.id, mod])
    );

  if (!weapon?.id) {
    return {
      success: false,
      installed: {},
      validation: validateBuild(null),
    };
  }

  function buildAttempt(slotChance) {
    const installed = {};
    const selectedMods = [];

    function canInstall(mod) {
      if (!mod?.id) return false;
      if (hasConflict(mod, weapon)) return false;

      return !selectedMods.some((selected) =>
        hasConflict(mod, selected)
      );
    }

    function buildSlots(owner, path = '', depth = 0) {
      if (depth > maxDepth) return;

      const slots = [...getSlots(owner)].sort(
        (a, b) => Number(isPistolGripSlot(b)) - Number(isPistolGripSlot(a))
      );

      for (const slot of slots) {
        const key = getSlotKey(path, slot);
        const required = isPistolGripSlot(slot);

        if (!required && random() > slotChance) continue;

        const allowedIds = (slot.filters?.allowedItems || [])
          .map((entry) => entry.id);

        const candidates = shuffle(
          allowedIds
            .map((id) => lookup.get(id))
            .filter(canInstall),
          random
        );

        for (const candidate of candidates) {
          installed[key] = candidate.id;
          selectedMods.push(candidate);

          buildSlots(candidate, key, depth + 1);
          break;
        }
      }
    }

    buildSlots(weapon);

    const validation = validateBuild(weapon, installed, lookup);

    return {
      success: validation.valid && Object.keys(installed).length > 0,
      installed,
      validation,
    };
  }

  const firstAttempt = buildAttempt(optionalSlotChance);

  if (firstAttempt.success) return firstAttempt;

  const fallbackAttempt = buildAttempt(1);

  if (fallbackAttempt.success) return fallbackAttempt;

  return {
    ...fallbackAttempt,
    success: false,
  };
}
