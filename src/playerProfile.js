export const PROFILE_KEY = (mode) => `tactical-lab-player-profile-${mode}`;

export const TRADERS = [
  { id: 'prapor', name: 'Прапор' },
  { id: 'therapist', name: 'Терапевт' },
  { id: 'fence', name: 'Скупщик' },
  { id: 'skier', name: 'Лыжник' },
  { id: 'peacekeeper', name: 'Миротворец' },
  { id: 'mechanic', name: 'Механик' },
  { id: 'ragman', name: 'Барахольщик' },
  { id: 'jaeger', name: 'Егерь' },
  { id: 'ref', name: 'Коллекционер' },
];

const DEFAULT_PROFILE = {
  playerLevel: '',
  fleaUnlocked: false,
  traders: Object.fromEntries(TRADERS.map((trader) => [trader.id, ''])),
  traderReputation: Object.fromEntries(TRADERS.map((trader) => [trader.id, ''])),
};

export function normalizeProfile(saved) {
  return {
    ...DEFAULT_PROFILE,
    ...saved,
    traders: { ...DEFAULT_PROFILE.traders, ...(saved?.traders ?? {}) },
    traderReputation: {
      ...DEFAULT_PROFILE.traderReputation,
      ...(saved?.traderReputation ?? {}),
    },
  };
}

export function readGuestProfile(mode) {
  try {
    const saved = JSON.parse(localStorage.getItem(PROFILE_KEY(mode)));
    return normalizeProfile(saved);
  } catch {
    return normalizeProfile(null);
  }
}

export function profileFromRow(row, mode) {
  const settings = row?.settings ?? {};
  return normalizeProfile(settings.playerProfiles?.[mode] ??
    (row?.selected_mode === mode ? settings.playerProfile : null));
}

export function withProfile(row, mode, profile) {
  const settings = row?.settings ?? {};
  const playerProfiles = { ...settings.playerProfiles };
  if (settings.playerProfile && ['pvp', 'pve'].includes(row.selected_mode)) {
    playerProfiles[row.selected_mode] ??= settings.playerProfile;
  }
  return { ...settings, playerProfiles: { ...playerProfiles, [mode]: profile } };
}
