import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { readProgress, saveProgress, objectiveKey, itemKey } from './questProgress.js';

export function useQuestProgress(mode, sessionUser) {
  const [progress, setProgress] = useState(() => sessionUser?.id
    ? { completed: [], checks: {} } : readProgress(mode));
  const [loadedProgressKey, setLoadedProgressKey] = useState('');
  const [warning, setSyncWarning] = useState('');

  useEffect(() => {
    let alive = true;
    const userId = sessionUser?.id ?? null;
    const ownerKey = `${userId ?? 'guest'}:${mode}`;

    async function loadProgress() {
      if (userId && supabase) {
        const { data, error } = await supabase
          .from('quest_progress')
          .select('quest_id, completed, checks')
          .eq('user_id', userId)
          .eq('mode', mode);

        if (!alive) return;
        if (error) {
          setSyncWarning(`Не удалось загрузить прогресс: ${error.message}`);
          return;
        }

        const rows = data ?? [];
        const completed = rows.filter((row) => row.completed).map((row) => row.quest_id);
        const checks = rows.reduce((result, row) => {
          Object.assign(result, row.checks ?? {});
          return result;
        }, {});

        setProgress({ completed, checks });
        setLoadedProgressKey(ownerKey);
      } else {
        if (!alive) return;
        setProgress(readProgress(mode));
        setLoadedProgressKey(ownerKey);
      }
    }

    loadProgress();
    return () => { alive = false; };
  }, [mode, sessionUser?.id]);

  function update(change, questId) {
    const ownerKey = `${sessionUser?.id ?? 'guest'}:${mode}`;
    if (loadedProgressKey !== ownerKey) return;

    const next = change(progress);
    setProgress(next);

    if (!sessionUser?.id || !supabase) {
      saveProgress(mode, next);
      return;
    }

    const checks = Object.fromEntries(
      Object.entries(next.checks).filter(([key]) => key.startsWith(`${questId}:`))
    );
    const completed = next.completed.includes(questId);

    async function saveCloudProgress() {
      let result;

      if (!completed && Object.keys(checks).length === 0) {
        result = await supabase.from('quest_progress').delete()
          .eq('user_id', sessionUser.id)
          .eq('mode', mode)
          .eq('quest_id', questId);
      } else {
        result = await supabase.from('quest_progress').upsert({
          user_id: sessionUser.id,
          mode,
          quest_id: questId,
          completed,
          checks,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,mode,quest_id' });
      }

      if (result.error) {
        setSyncWarning(`Не удалось сохранить прогресс: ${result.error.message}`);
      }
    }

    saveCloudProgress();
  }

  function toggleQuest(id) {
    update((current) => {
      const next = current.completed.includes(id)
        ? current.completed.filter((x) => x !== id)
        : [...current.completed, id];
      return { ...current, completed: next };
    }, id);
  }

  // Галочка на всей цели (для целей со списком предметов — сразу на все предметы)
  function toggleObjective(task, objective, index) {
    update((current) => {
      const key = objectiveKey(task, objective, index);
      const value = !current.checks[key];
      const nextChecks = { ...current.checks };
      const set = (k) => { if (value) nextChecks[k] = true; else delete nextChecks[k]; };
      set(key);
      (objective.items ?? []).forEach((_, j) => set(itemKey(key, j)));
      return { ...current, checks: nextChecks };
    }, task.id);
  }

  // Галочка на одном предмете; цель считается выполненной, когда отмечены все предметы
  function toggleItem(task, objective, index, itemIndex) {
    update((current) => {
      const key = objectiveKey(task, objective, index);
      const k = itemKey(key, itemIndex);
      const nextChecks = { ...current.checks };
      if (nextChecks[k]) delete nextChecks[k]; else nextChecks[k] = true;
      const all = (objective.items ?? []).every((_, j) => nextChecks[itemKey(key, j)]);
      if (all) nextChecks[key] = true; else delete nextChecks[key];
      return { ...current, checks: nextChecks };
    }, task.id);
  }

  return { progress, ready: Boolean(loadedProgressKey), warning, toggleQuest, toggleItem, toggleObjective };
}
