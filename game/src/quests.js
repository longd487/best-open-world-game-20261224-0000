// The quest chain: four linked errands that walk the player across the
// whole valley — talk in the home village, travel the road to a second
// village, search a ruin, clear a raider camp, and finish by ringing the
// shrine bell. Each quest names real generated places, so the journal, the
// minimap marker and the compass bearing always agree with the world.

import { compassBearing } from './worldgen.js';

export function makeQuestChain(world) {
  const v = world.villages;
  const ruin = world.pois.find((p) => p.kind === 'ruin');
  const camp = world.pois.find((p) => p.kind === 'camp');
  const shrine = world.pois.find((p) => p.kind === 'shrine');
  const home = v[0]?.name || 'the village';
  const second = v[1]?.name || 'the next village';
  const third = v[2]?.name || second;

  return [
    {
      id: 'q1', title: 'Roads and Rumours', giver: home,
      intro: `Nobody in ${home} travels after dark any more. Ask around, then walk the road to ${second} and see the valley with your own eyes.`,
      steps: [
        { type: 'talk', role: 'quest', text: `Speak with a villager in ${home} (E)` },
        { type: 'visit', x: v[1]?.x, y: v[1]?.y, place: second, text: `Travel the road to ${second}` },
      ],
      reward: { gold: 30, xp: 25 },
    },
    {
      id: 'q2', title: 'The Lost Cart', giver: second,
      intro: `A cart vanished near ${ruin?.name || 'the ruins'}. Its ledger lists every debt in ${second} — bring it back before the raiders learn to read.`,
      steps: [
        { type: 'visit', x: ruin?.x, y: ruin?.y, place: ruin?.name, text: `Search ${ruin?.name || 'the ruins'} for the lost cart` },
        { type: 'fetch', item: 'cart-ledger', x: ruin?.x, y: ruin?.y, place: ruin?.name, text: 'Recover the cart ledger (E at the ruin)' },
        { type: 'talk', role: 'quest', x: v[1]?.x, y: v[1]?.y, place: second, text: `Return the ledger in ${second}` },
      ],
      reward: { gold: 60, xp: 45, item: 'potion' },
    },
    {
      id: 'q3', title: 'Clear the Camp', giver: second,
      intro: `${camp?.name || 'The raider camp'} taxes every cart on the road, and after dark its raiders hunt travellers. Drive them off — by day, if you are wise.`,
      steps: [
        { type: 'clear', x: camp?.x, y: camp?.y, count: 3, place: camp?.name, text: `Drive off the raiders at ${camp?.name || 'the camp'} (Space to swing)` },
      ],
      reward: { gold: 100, xp: 85 },
    },
    {
      id: 'q4', title: 'The Shrine Bell', giver: third,
      intro: `The bell at ${shrine?.name || 'the shrine'} has been silent for weeks, and the valley\u2019s luck with it. Climb to the shrine and ring it — the villages will hear.`,
      steps: [
        { type: 'visit', x: shrine?.x, y: shrine?.y, place: shrine?.name, text: `Reach ${shrine?.name || 'the shrine'}` },
        { type: 'fetch', item: 'shrine-bell', x: shrine?.x, y: shrine?.y, place: shrine?.name, text: 'Ring the shrine bell (E)' },
      ],
      reward: { gold: 150, xp: 130, item: 'potion' },
    },
  ];
}

export class QuestLog {
  constructor(chain) {
    this.chain = chain;
    this.idx = 0;          // current quest
    this.step = 0;         // current step inside it
    this.done = [];        // finished quest ids
    this.progress = {};    // counters, e.g. raiders driven off
  }

  current() { return this.chain[this.idx] || null; }
  objective() {
    const q = this.current();
    return q ? q.steps[this.step] : null;
  }
  isComplete() { return this.idx >= this.chain.length; }

  objectiveText(player) {
    const q = this.current();
    if (!q) return 'All quests complete — the valley is yours to roam.';
    const s = q.steps[this.step];
    let text = s.text;
    if (s.type === 'clear') {
      text += ` (${this.progress[q.id] || 0}/${s.count})`;
    }
    if (player && s.x !== undefined && s.y !== undefined) {
      const d = Math.round(Math.hypot(s.x + 0.5 - player.x, s.y + 0.5 - player.y));
      if (d > 3) text += ` — ${d} paces ${compassBearing(player.x, player.y, s.x, s.y)}`;
    }
    return text;
  }

  // Feed one game event; returns {quest, stepDone} when something advanced,
  // with quest set only when a whole quest completed (reward already paid
  // into the player by the caller via applyReward, or here if passed).
  advance(event, player) {
    const q = this.current();
    if (!q) return null;
    const s = q.steps[this.step];

    if (s.type === 'clear') {
      if (event.type !== 'clear') return null;
      this.progress[q.id] = (this.progress[q.id] || 0) + 1;
      if (this.progress[q.id] < s.count) return { stepDone: false, progress: this.progress[q.id] };
    } else {
      const match =
        s.type === event.type &&
        (s.type !== 'visit' || Math.hypot(event.x - s.x, event.y - s.y) <= 2.2) &&
        (s.type !== 'fetch' || event.item === s.item) &&
        (s.type !== 'talk' || event.role === s.role);
      if (!match) return null;
    }

    this.step += 1;
    if (this.step < q.steps.length) return { stepDone: true, quest: null };

    this.done.push(q.id);
    this.idx += 1;
    this.step = 0;
    if (player) this.applyReward(q, player);
    return { stepDone: true, quest: q };
  }

  applyReward(quest, player) {
    player.gold += quest.reward.gold || 0;
    if (quest.reward.item) {
      player.inv[quest.reward.item] = (player.inv[quest.reward.item] || 0) + 1;
    }
    // XP and level-ups live in entities.gainXp; main.js calls it with the
    // same amount so the level-up fanfare can play in one place.
  }

  serialize() {
    return { idx: this.idx, step: this.step, done: this.done, progress: this.progress };
  }
  static restore(chain, data) {
    const log = new QuestLog(chain);
    if (data) Object.assign(log, data);
    return log;
  }
}
