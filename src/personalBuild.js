import { getItemEconomy, calculateBuildEconomy } from './economy.js';
import { generateMetaBuild } from './metaGenerator.js';

export function shoppingList(economy) {
  const groups = new Map();
  if (!economy.weapon) return null;
  for (const item of [economy.weapon, ...economy.mods]) {
    if (item.status !== 'available' || !Number.isFinite(item.price) || item.price <= 0) return null;
    const row = groups.get(item.id) ?? { ...item, count: 0, subtotal: 0 };
    row.count++;
    if (!(row.count <= item.maxCount)) return null;
    row.subtotal += item.price;
    groups.set(item.id, row);
  }
  const rows = [...groups.values()];
  return { rows, total: rows.reduce((sum, row) => sum + row.subtotal, 0) };
}

export function personalBuild(weapon, modsById, { mode, priority, budget, data, context }) {
  const fail = message => ({ success: false, message });
  if (!weapon?.id || !Number.isSafeInteger(budget) || budget < 1) {
    return fail('Выбери оружие и укажи бюджет всей сборки в целых рублях.');
  }
  if (data?.mode !== (mode === 'pve' ? 'pve' : 'regular') || !data?.items || data.offline) {
    return fail('Для подбора нужны актуальные цены выбранного режима.');
  }
  if (context?.profile?.status !== 'ready' || !Number(context.profile.data?.playerLevel)) {
    return fail('Укажи уровень персонажа и данные торговцев в профиле.');
  }
  const getEconomy = id => getItemEconomy(id, data, context);
  const base = getEconomy(weapon.id);
  if (base?.status !== 'available') {
    return fail('Нет подтверждённого предложения для оружия. Проверь режим, профиль и доступ к барахолке.');
  }
  if (base.price >= budget) return fail('Бюджета не хватает на оружие и обвес.');
  const result = generateMetaBuild(weapon, modsById, {
    priority, getEconomy, budget: budget - base.price,
  });
  if (!result.success) return fail('Для доступных предложений не удалось собрать комплект в пределах бюджета.');
  const mods = Object.values(result.installed).map(id => modsById.get(id));
  const list = shoppingList(calculateBuildEconomy(weapon, mods, data, context));
  if (!list || list.total > budget) return fail('Не удалось подтвердить стоимость или количество предметов.');
  return { ...result, list };
}
