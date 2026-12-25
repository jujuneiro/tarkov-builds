import { getSlotKey, hasConflict, isPistolGripSlot, validateBuild } from './buildValidator.js';

const MAX_DEPTH = 9;
const slotName = (slot) => (slot.nameId || slot.name || '').toLowerCase();

function slotPriority(slot) {
  const name = slotName(slot);
  if (/handguard|foregrip/.test(name)) return 0;
  return name.includes('launcher') ? 100 : 10;
}

function scoreMod(mod, priority) {
  const { recoilModifier: recoil = 0, ergonomics: ergo = 0 } = mod.properties ?? {};
  if (priority === 'recoil') return -recoil * 10000 + ergo;
  if (priority === 'ergo') return ergo * 1000 - recoil;
  return ergo * 2 - recoil * 800;
}

function better(candidate, current) {
  return candidate && (!current || candidate.score > current.score ||
    (candidate.score === current.score && candidate.spent < current.spent));
}

export function generateMetaBuild(weapon, modsById, {
  priority = 'recoil', budget = null, getEconomy,
} = {}) {
  const failure = (reason) => ({ success: false, installed: {}, spent: 0, reason });
  if (!weapon?.id) return failure('weapon');
  if (budget !== null && (!Number.isFinite(budget) || budget <= 0)) {
    return failure('budget');
  }

  // Кэш действует только в рамках одного запуска с выбранным профилем и ценами.
  const candidates = new Map();
  function candidateFor(id) {
    if (candidates.has(id)) return candidates.get(id);
    candidates.set(id, null);
    const mod = modsById.get(id);
    if (!mod || hasConflict(mod, weapon)) return null;
    const text = [mod.name, mod.shortName, mod.id].join(' ').toLowerCase();
    if (/bipod|сошк/.test(text)) return null;

    let price = 0;
    let maxCount = Infinity;
    if (budget !== null) {
      const offer = getEconomy?.(id);
      if (offer?.status !== 'available' || !Number.isFinite(offer.price) || offer.price <= 0) {
        return null;
      }
      price = offer.price;
      maxCount = offer.maxCount ?? Infinity;
    }

    const candidate = {
      mod, price, maxCount, leaf: !mod.properties?.slots?.length, score: scoreMod(mod, priority),
      flashlight: /flashlight|weaponlight|tactical light|фонар|факел/.test(text),
    };
    candidates.set(id, candidate);
    return candidate;
  }

  function add(plan, owner, slot, id, item = candidateFor(id)) {
    if (!item || (item.flashlight && plan.flashlight)) return null;
    if (item.maxCount !== Infinity && plan.parts.filter(part => part.mod.id === id).length >= item.maxCount) {
      return null;
    }
    const spent = plan.spent + item.price;
    if (budget !== null && spent > budget) return null;
    if (plan.parts.some((part) => hasConflict(item.mod, part.mod))) return null;

    const path = getSlotKey(owner.path, slot);
    const part = { mod: item.mod, path, depth: owner.depth + 1 };
    return {
      parts: [...plan.parts, part], spent, score: plan.score + item.score,
      flashlight: plan.flashlight || item.flashlight,
    };
  }

  const requiredSlots = (owner) => (owner.mod.properties?.slots ?? [])
    .filter(isPistolGripSlot)
    .map((slot) => ({ owner, slot }));

  // Сначала закрываем все обязательные слоты, в том числе у самих рукояток.
  // Если продолжение не помещается в бюджет, пробуем другую комбинацию.
  function completeRequired(plan, pending) {
    if (!pending.length) return plan;
    const [{ owner, slot }, ...rest] = pending;
    if (owner.depth >= MAX_DEPTH) return null;

    let best = null;
    for (const { id } of slot.filters?.allowedItems ?? []) {
      const next = add(plan, owner, slot, id);
      if (!next) continue;
      const nested = requiredSlots(next.parts.at(-1));
      const complete = completeRequired(next, [...nested, ...rest]);
      if (better(complete, best)) best = complete;
    }
    return best;
  }

  // Оцениваем крепление вместе с реально доступными дочерними модулями.
  // У каждой ветки свой остаток бюджета и полный список уже выбранных деталей.
  function fillOptional(plan, owners) {
    let fallback = null;
    let fallbackIsMagazine = false;
    for (const owner of owners) {
      if (owner.depth >= MAX_DEPTH) continue;
      let slots = (owner.mod.properties?.slots ?? []).filter((slot) => !isPistolGripSlot(slot));
      if (priority === 'recoil') {
        slots = slots.filter((slot) => !/scope|sight|optic|прицел|целик|мушка/i.test(
          slot.nameId + ' ' + slot.name,
        )).sort((a, b) => slotPriority(a) - slotPriority(b));
      }

      for (const slot of slots) {
        let best = null;
        for (const { id } of slot.filters?.allowedItems ?? []) {
          const item = candidateFor(id);
          if (!item) continue;
          // Без дочерних слотов оценка окончательная. Не создаём заведомо проигрывающие ветви.
          if (item.leaf) {
            const score = plan.score + item.score;
            if ((plan.parts.length && score <= plan.score) ||
                (best && (score < best.score || (score === best.score && plan.spent + item.price >= best.spent)))) continue;
            const leaf = add(plan, owner, slot, id, item);
            if (leaf) best = leaf;
            continue;
          }
          const next = add(plan, owner, slot, id, item);
          if (!next) continue;
          const complete = completeRequired(next, requiredSlots(next.parts.at(-1)));
          if (!complete) continue;
          const branch = fillOptional(complete, complete.parts.slice(plan.parts.length));
          if (better(branch, best)) best = branch;
        }
        if (best && best.score > plan.score) {
          plan = best;
        } else if (best && !plan.parts.length) {
          // Если улучшений нет, при равной оценке предпочитаем магазин креплению.
          const magazine = slotName(slot).includes('magazine');
          if (better(best, fallback) || (magazine && !fallbackIsMagazine && best.score === fallback.score)) {
            fallback = best;
            fallbackIsMagazine = magazine;
          }
        }
      }
    }
    return !plan.parts.length && fallback ? fallback : plan;
  }

  const root = { mod: weapon, path: '', depth: 0 };
  const empty = { parts: [], spent: 0, score: 0, flashlight: false };
  const base = completeRequired(empty, requiredSlots(root));
  if (!base) return failure('required');

  const plan = fillOptional(base, [root, ...base.parts]);
  if (!plan.parts.length) return failure('empty');
  const installed = Object.fromEntries(plan.parts.map(({ path, mod }) => [path, mod.id]));
  const validation = validateBuild(weapon, installed, modsById);
  if (!validation.valid || validation.installedCount !== plan.parts.length) {
    return failure('invalid');
  }
  return { success: true, installed, spent: plan.spent, improved: plan.score > 0 };
}
