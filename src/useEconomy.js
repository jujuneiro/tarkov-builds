import { useEffect, useState } from 'react';
import { loadEconomyData } from './market.js';
import { loadEconomyContext } from './playerContext.js';

export function useEconomy(mode, userId, page) {
  const [market, setMarket] = useState(null);
  const [player, setPlayer] = useState(null);
  const key = [mode, userId ?? 'guest', page].join(':');

  useEffect(() => {
    let active = true;
    const refresh = () => loadEconomyData(mode).then((data) => {
      if (active) setMarket({ mode, data, status: 'ready' });
    }).catch(() => {
      if (active) setMarket({ mode, data: null, status: 'error' });
    });
    refresh();
    const timer = window.setInterval(refresh, 305000);
    return () => { active = false; window.clearInterval(timer); };
  }, [mode]);

  useEffect(() => {
    let active = true;
    loadEconomyContext(mode, userId ? { id: userId } : null).then((context) => {
      if (active) setPlayer({ key, context });
    }).catch((error) => {
      const failure = { status: 'error', error: error.message };
      if (active) setPlayer({ key, context: { profile: failure, quests: failure } });
    });
    return () => { active = false; };
  }, [mode, userId, key]);

  return {
    economyData: market?.mode === mode ? market.data : null,
    economyStatus: market?.mode === mode ? market.status : 'loading',
    economyContext: player?.key === key ? player.context : null,
  };
}
