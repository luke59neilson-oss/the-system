import { describe, expect, it } from 'vitest';
import { characterChangeRefusal } from '../src/ai/dockRefusal';

describe('characterChangeRefusal (MX.6: never a character’s numbers)', () => {
  const names = ['Jake', 'Mira Vale'];
  it('refuses asking it to change a character’s XP, with the reason', () => {
    const r = characterChangeRefusal('Give Jake 500 XP for the bell', names);
    expect(r).toContain('can’t change Jake’s XP');
    expect(r).toContain('yours to make in the console');
    expect(characterChangeRefusal('raise mira vale’s strength by 3', names)).toContain('Mira Vale');
    expect(characterChangeRefusal('remove the knife from Jake’s inventory', names)).not.toBeNull();
  });
  it('lets ordinary questions through', () => {
    expect(characterChangeRefusal('What level is Jake?', names)).toBeNull();
    expect(characterChangeRefusal('Give me three bandit NPCs at level 5', names)).toBeNull();
    expect(characterChangeRefusal('Describe a sword that would suit Jake', names)).toBeNull();
    expect(characterChangeRefusal('Give Jake a nickname', names)).toBeNull();
    expect(characterChangeRefusal('anything', [''])).toBeNull();
  });
  it('lets requests for new records naming a character through (review round 1)', () => {
    expect(characterChangeRefusal('Add a skill for Jake that boosts his health', names)).toBeNull();
    expect(characterChangeRefusal('Give Jake a level 5 item', names)).toBeNull();
    expect(
      characterChangeRefusal('Write a backstory where Jake’s strength fails him', names),
    ).toBeNull();
    expect(characterChangeRefusal('Set Jake’s XP to 900', names)).not.toBeNull();
  });
  it('still refuses number changes that merely mention a record word (review round 2)', () => {
    for (const q of [
      'Give Jake 500 XP as a reward',
      'Set Jake’s level to 5 for the story',
      'Note: raise Jake’s strength',
      'Add 5 levels to Jake’s class',
      'Take the sword item out of Jake’s inventory',
    ]) {
      expect(characterChangeRefusal(q, names), q).not.toBeNull();
    }
  });
});
