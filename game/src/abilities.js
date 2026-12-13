// abilities.js — signature skills for every class and enemy type.
// Targeting shapes (single / cross / blast / self) are declared here so the
// renderer can paint the exact AoE the resolution will hit.

export const ABILITIES = {
  shieldwall: { name: 'Shield Wall', icon: '🛡', key: '1', cooldown: 3, target: 'self',
    desc: 'You + adjacent allies gain Shield (+4 DEF) for 2 turns' },
  volley:     { name: 'Volley', icon: '🏹', key: '1', cooldown: 3, target: 'tile', range: [2, 4],
    shape: 'cross', power: 0.7, desc: 'Arrows rain on a cross at range 2–4 (70% ATK)' },
  fireball:   { name: 'Fireball', icon: '🔥', key: '1', cooldown: 3, target: 'tile', range: [1, 3],
    shape: 'blast', power: 0.9, burn: true, desc: 'Blast radius 1 at range 3, sets foes burning' },
  heal:       { name: 'Heal', icon: '✚', key: '1', cooldown: 2, target: 'ally', range: [0, 3],
    amount: 14, desc: 'Restore 14 HP to an ally within 3 tiles' },
  dash:       { name: 'Dash', icon: '💨', key: '1', cooldown: 3, target: 'self',
    desc: '+3 movement this turn — reposition, then strike' },
  charge:     { name: 'Charge', icon: '🐎', key: '1', cooldown: 3, target: 'self',
    desc: '+3 movement; your next hit deals +6 and knocks back' },
  slam:       { name: 'Slam', icon: '🪓', key: '1', cooldown: 3, target: 'foe', range: [1, 1],
    power: 1.3, desc: 'A crushing blow: 130% damage' },
  hex:        { name: 'Hex Bolt', icon: '☠', key: '1', cooldown: 3, target: 'foe', range: [1, 3],
    power: 0.9, desc: 'Hexed foes take +2 damage from every hit' },
  rally:      { name: 'Rally', icon: '👑', key: '1', cooldown: 4, target: 'self',
    desc: 'All Ashen allies gain Shield and heal 6' },
};

export function abilityOf(unit) { return ABILITIES[unit.ability]; }
export function abilityReady(unit) { return unit.cooldown <= 0; }

// Tiles covered by a shaped ability centred on (cx, cy).
export function shapeTiles(shape, cx, cy) {
  if (shape === 'cross') {
    return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }));
  }
  if (shape === 'blast') { // plus-shape radius 1 + diagonals at half? keep plus: readable
    return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
            [1, 1], [1, -1], [-1, 1], [-1, -1]]
      .map(([dx, dy]) => ({ x: cx + dx, y: cy + dy }));
  }
  return [{ x: cx, y: cy }];
}

// Apply a self/ally ability. Tile/foe abilities are resolved in main.js via
// combat so floaters, particles and sound stay in one place.
// Returns {log, floaters:[{unit,text,kind}]}.
export function applySupportAbility(units, caster) {
  const floaters = [];
  let log = '';
  if (caster.ability === 'shieldwall') {
    const guarded = units.filter((u) => u.alive && u.team === caster.team
      && Math.abs(u.x - caster.x) + Math.abs(u.y - caster.y) <= 1);
    for (const u of guarded) {
      u.statuses.shield = 2;
      floaters.push({ unit: u, text: '🛡 SHIELD', kind: 'shield' });
    }
    log = `<b>${caster.name}</b> raises a <b>Shield Wall</b> over ${guarded.length} allies.`;
  } else if (caster.ability === 'dash') {
    caster.moveLeft += 3;
    floaters.push({ unit: caster, text: '💨 DASH +3', kind: 'buff' });
    log = `<b>${caster.name}</b> dashes — +3 movement.`;
  } else if (caster.ability === 'charge') {
    caster.moveLeft += 3;
    caster.statuses.charge = 1;
    floaters.push({ unit: caster, text: '🐎 CHARGE!', kind: 'buff' });
    log = `<b>${caster.name}</b> lowers the lance and <b>charges</b>!`;
  } else if (caster.ability === 'rally') {
    const host = units.filter((u) => u.alive && u.team === caster.team);
    for (const u of host) {
      u.statuses.shield = 2;
      u.hp = Math.min(u.maxHp, u.hp + 6);
      floaters.push({ unit: u, text: '👑 +6 🛡', kind: 'shield' });
    }
    log = `<b>${caster.name}</b> <b>RALLIES</b> the Ashen host — shielded and healed!`;
  }
  caster.cooldown = ABILITIES[caster.ability].cooldown;
  return { log, floaters };
}

export function applyHeal(caster, target) {
  const amount = Math.min(ABILITIES.heal.amount, target.maxHp - target.hp);
  target.hp += amount;
  caster.cooldown = ABILITIES.heal.cooldown;
  return {
    amount,
    log: `<b>${caster.name}</b> heals <b>${target.name}</b> for <span class="good">${amount} HP</span>.`,
    floaters: [{ unit: target, text: `+${amount} ✚`, kind: 'heal' }],
  };
}
