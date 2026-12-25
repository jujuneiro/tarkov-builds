export function planningFields(task, traders) {
  return {
    required: (task.taskRequirements ?? []).map(({ task: id, status }) => ({ id, status })),
    traders: (task.traderRequirements ?? []).map(r => ({
      id: traders[r.trader]?.normalizedName, type: r.requirementType,
      comparison: r.compareMethod, value: r.value,
    })),
    faction: task.factionName,
    delay: task.availableDelaySecondsMin,
    extra: [...new Set((task.otherRequirements ?? []).map(r => r.type))],
  };
}

export function objectiveItems(objective, itemNames, description) {
  const ids = objective.items?.length
    ? objective.items.map(item => typeof item === 'string' ? item : item.item ?? item.id)
    : [objective.questItem ?? objective.markerItem].filter(Boolean);
  if (!ids.length) return [];
  const names = ids.map(id => itemNames.get(id)).filter(Boolean);
  // В исходных данных count относится ко всей группе альтернатив.
  return [{
    id: ids.length === 1 ? ids[0] : undefined,
    alternatives: ids.length > 1 ? ids : undefined,
    examples: ids.length > 1 ? names.slice(0, 3) : undefined,
    name: ids.length === 1 ? names[0] ?? description : description,
    count: objective.count ?? null, foundInRaid: Boolean(objective.foundInRaid),
    dogTagLevel: objective.dogTagLevel || undefined,
    minDurability: objective.minDurability || undefined,
    maxDurability: objective.maxDurability < 100 ? objective.maxDurability : undefined,
  }];
}
