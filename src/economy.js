const toNumber = (value) => {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

function checkTraderOffer(offer, data, context) {
  const trader = data.traders?.[offer.trader];

  if (!trader?.normalizedName) {
    return { status: 'unknown', reason: 'Неизвестный торговец' };
  }

  const traderId = trader.normalizedName;
  const mainTraders = [
    'prapor', 'therapist', 'fence', 'skier',
    'peacekeeper', 'mechanic', 'ragman', 'jaeger', 'ref',
  ];

  if (!mainTraders.includes(traderId)) {
    return { status: 'unknown', reason: 'Торговец не учитывается в экономике' };
  }

  if (context.profile?.status !== 'ready' || !context.profile.data) {
    return { status: 'unknown', reason: 'Профиль не загружен' };
  }

  const profile = context.profile.data;
  const traderLevel = toNumber(profile.traders?.[traderId]);
  const reputation = toNumber(profile.traderReputation?.[traderId]);
  const playerLevel = toNumber(profile.playerLevel);
  const requiredLevel = toNumber(offer.minTraderLevel);

  if (requiredLevel === null || !Number.isInteger(traderLevel) || traderLevel < 0 || traderLevel > 4) {
    return { status: 'unknown', reason: 'Не указан уровень торговца' };
  }

  if (traderLevel < requiredLevel) {
    return {
      status: 'unavailable',
      reason: `Нужен уровень торговца ${requiredLevel}`,
    };
  }

  const levelData = (trader.levels ?? []).find(
    (level) => Number(level.level) === requiredLevel,
  );

  if (!levelData) {
    return { status: 'unknown', reason: 'Нет требований уровня торговца' };
  }

  const requiredPlayerLevel = toNumber(levelData.requiredPlayerLevel);
  const requiredReputation = toNumber(levelData.requiredReputation);
  if (requiredPlayerLevel === null || requiredReputation === null || Number(levelData.requiredCommerce) > 0) {
    return { status: 'unknown', reason: 'Требования торговца подтверждены не полностью' };
  }
  if (!(offer.restockAmount > 0 && offer.buyLimit > 0)) {
    return { status: 'unknown', reason: 'Нет подтверждённого остатка или лимита' };
  }
  const failures = [];
  const unknowns = [];

  if (requiredPlayerLevel !== null) {
    if (!Number.isInteger(playerLevel) || playerLevel < 1 || playerLevel > 79) {
      unknowns.push('Не указан уровень персонажа');
    } else if (playerLevel < requiredPlayerLevel) {
      failures.push(`Нужен ${requiredPlayerLevel} уровень персонажа`);
    }
  }

  if (requiredReputation !== null) {
    if (reputation === null) {
      unknowns.push('Не указана репутация торговца');
    } else if (reputation < requiredReputation) {
      failures.push(`Нужна репутация ${requiredReputation}`);
    }
  }

  if (offer.taskUnlock) {
    if (context.quests?.status !== 'ready') {
      unknowns.push('Прогресс квестов не загружен');
    } else if (!context.quests.completed.includes(offer.taskUnlock)) {
      failures.push('Не выполнен квест для покупки');
    }
  }

  if (failures.length) {
    return { status: 'unavailable', reason: failures.join('; ') };
  }

  if (unknowns.length) {
    return { status: 'unknown', reason: unknowns.join('; ') };
  }

  return { status: 'available', reason: 'Требования выполнены' };
}

function checkFlea(item, context) {
  if (item.types?.includes('noFlea') || !(item.lastOfferCount > 0)) {
    return { status: 'unavailable', reason: 'Продажа запрещена или нет предложений' };
  }
  if (context.profile?.data?.fleaUnlocked !== true) {
    return { status: 'unknown', reason: 'Подтверди доступ к барахолке в профиле' };
  }
  const requiredLevel = toNumber(item.minLevelForFlea);

  if (requiredLevel === null) {
    return { status: 'unknown', reason: 'Нет данных об уровне барахолки' };
  }

  if (context.profile?.status !== 'ready') {
    return { status: 'unknown', reason: 'Профиль не загружен' };
  }

  const playerLevel = toNumber(context.profile.data?.playerLevel);

  if (!Number.isInteger(playerLevel) || playerLevel < 1 || playerLevel > 79) {
    return { status: 'unknown', reason: 'Не указан уровень персонажа' };
  }

  return playerLevel >= requiredLevel
    ? { status: 'available', reason: 'Уровень барахолки доступен' }
    : { status: 'unavailable', reason: `Нужен ${requiredLevel} уровень персонажа` };
}

export function getItemEconomy(itemId, data, context) {
  context = context ?? {};
  const property = data.items?.[itemId];
  if (!property) return null;

  const fleaPrice = toNumber(property.lastLowPrice);
  const offers = (property.buyFromTrader ?? []).map((offer) => ({
    source: 'trader',
    trader: data.traders?.[offer.trader]?.normalizedName ?? null,
    price: toNumber(offer.priceRUB),
    originalPrice: toNumber(offer.price),
    currency: offer.currency,
    maxCount: Math.min(offer.restockAmount, offer.buyLimit),
    ...checkTraderOffer(offer, data, context),
  })).filter((offer) => offer.price > 0);

  const sources = [];

  if (fleaPrice > 0) {
    sources.push({
      source: 'flea',
      price: fleaPrice,
      maxCount: property.lastOfferCount,
      ...checkFlea(property, context),
    });
  }

  sources.push(...offers);

  if (!sources.length) {
    return {
      itemId,
      price: null,
      status: 'unknown',
      sources: [],
    };
  }

  const available = sources
    .filter((source) => source.status === 'available')
    .sort((a, b) => a.price - b.price);

  const unknown = sources
    .filter((source) => source.status === 'unknown')
    .sort((a, b) => a.price - b.price);

  const unavailable = sources
    .filter((source) => source.status === 'unavailable')
    .sort((a, b) => a.price - b.price);

  const selected = available[0] ?? unknown[0] ?? unavailable[0];

  return {
    itemId,
    price: selected?.price ?? null,
    currency: selected?.currency ?? 'RUB',
    originalPrice: selected?.originalPrice ?? selected?.price ?? null,
    maxCount: selected?.maxCount ?? 0,
    source: selected?.source ?? null,
    trader: selected?.trader ?? null,
    status: selected?.status ?? 'unknown',
    sources,
  };
}




export function calculateBuildEconomy(weapon, installedMods, data, context = {}) {
  if (!weapon || !data?.items) {
    return {
      status: 'loading',
      weapon: null,
      mods: [],
      weaponPrice: null,
      modsTotal: null,
      total: null,
    };
  }

  const getBuildItem = (item) => {
    const economy = getItemEconomy(item.id, data, context);

    return {
      id: item.id,
      name: item.name ?? item.shortName ?? item.id,
      shortName: item.shortName ?? item.name ?? item.id,
      ...(economy ?? {
        price: null,
        source: null,
        status: 'unknown',
        sources: [],
      }),
    };
  };

  const weaponItem = getBuildItem(weapon);
  const modItems = (Array.isArray(installedMods) ? installedMods : [])
    .map(getBuildItem);

  const modsComplete = modItems.every((item) => item.price !== null);
  const weaponPrice = weaponItem.price;
  const modsTotal = modsComplete
    ? modItems.reduce((sum, item) => sum + item.price, 0)
    : null;

  const total = weaponPrice !== null && modsTotal !== null
    ? weaponPrice + modsTotal
    : null;

  const items = [weaponItem, ...modItems];
  const status = items.some((item) => item.status === 'unknown')
    ? 'unknown'
    : items.some((item) => item.status === 'unavailable')
      ? 'unavailable'
      : 'available';

  return {
    status,
    weapon: weaponItem,
    mods: modItems,
    weaponPrice,
    modsTotal,
    total,
    modsComplete,
    itemCount: items.length,
    pricedCount: items.filter((item) => item.price !== null).length,
  };
}
