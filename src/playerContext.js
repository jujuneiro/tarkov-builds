import { supabase } from './supabase';

import { PROFILE_KEY, normalizeProfile, profileFromRow } from './playerProfile.js';
import { progressKey as PROGRESS_KEY } from './questProgress.js';

function readGuestJson(key, fallback) {
  const raw = localStorage.getItem(key);
  return raw === null ? fallback : JSON.parse(raw);
}

export async function loadEconomyContext(mode, sessionUser) {
  const apiMode = mode === 'pve' ? 'pve' : 'pvp';
  const userId = sessionUser?.id && supabase ? sessionUser.id : null;

  if (!userId) {
    let profileResult;
    let questResult;

    try {
      profileResult = {
        status: 'ready',
        data: normalizeProfile(
          readGuestJson(PROFILE_KEY(apiMode), null),
        ),
      };
    } catch (error) {
      profileResult = { status: 'error', error: error.message };
    }

    try {
      const progress = readGuestJson(PROGRESS_KEY(apiMode), { completed: [] });
      questResult = {
        status: 'ready',
        checks: progress?.checks ?? {},
        completed: Array.isArray(progress?.completed) ? progress.completed : [],
      };
    } catch (error) {
      questResult = { status: 'error', error: error.message };
    }

    return {
      profile: profileResult,
      quests: questResult,
    };
  }

  const [profileResult, questResult] = await Promise.all([
    supabase.from('user_settings')
      .select('selected_mode, settings')
      .eq('user_id', userId)
      .maybeSingle(),

    supabase.from('quest_progress')
      .select('quest_id, completed, checks')
      .eq('user_id', userId)
      .eq('mode', apiMode),
  ]);

  return {
    profile: profileResult.error
      ? { status: 'error', error: profileResult.error.message }
      : { status: 'ready', data: profileFromRow(profileResult.data, apiMode) },

    quests: questResult.error
      ? { status: 'error', error: questResult.error.message }
      : {
          status: 'ready',
          checks: Object.assign({}, ...(questResult.data ?? []).map(row => row.checks ?? {})),
          completed: (questResult.data ?? [])
            .filter((row) => row.completed)
            .map((row) => row.quest_id),
        },
  };
}
