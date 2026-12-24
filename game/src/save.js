// Save / load. A save is the seed plus the player's story so far — the
// world itself is never stored, because the seed regrows it exactly.
// localStorage for the K key, JSON export/import for sharing a valley.

const KEY = 'shrine-bell-save-v1';

export function serializeGame(state) {
  return JSON.stringify({
    v: 1,
    seed: state.seed,
    player: {
      x: state.player.x, y: state.player.y,
      hp: state.player.hp, maxHp: state.player.maxHp,
      gold: state.player.gold, level: state.player.level, xp: state.player.xp,
      inv: state.player.inv,
    },
    quests: state.quests.serialize(),
    time: state.time,
    discovered: [...state.discovered],
    raidersDown: state.npcs.filter((n) => n.hostile && n.hp <= 0).map((n) => n.id),
  });
}

export function parseSave(json) {
  const data = JSON.parse(json);
  if (!data || data.v !== 1 || typeof data.seed !== 'string') {
    throw new Error('not a Shrine Bell save');
  }
  return data;
}

export function saveToStorage(state) {
  try {
    localStorage.setItem(KEY, serializeGame(state));
    return true;
  } catch {
    return false;
  }
}

export function loadFromStorage() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? parseSave(raw) : null;
  } catch {
    return null;
  }
}

export function clearSave() {
  try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
}
