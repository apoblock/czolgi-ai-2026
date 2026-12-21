import { beforeEach, describe, expect, it } from 'vitest';
import { Game } from '../src/engine/Game';
import { startMatch, stubAudio } from './helpers';

describe('shop purchases', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('buys a weapon through the game and shares it across that player vehicles', () => {
    const game = new Game();
    startMatch(game);
    const buyer = game.players[0];
    const moneyBefore = buyer.money;

    expect(game.purchaseWeapon(0, 'heavy')).toBe(true);
    expect(buyer.money).toBe(moneyBefore - 1200);
    expect(game.playerWeaponsStock[0].heavy).toBe(1);
    expect(game.vehicles.filter(v => v.playerIndex === 0).every(v => v.weapons.heavy === 1)).toBe(true);
  });

  it('refuses a purchase the player cannot afford', () => {
    const game = new Game();
    startMatch(game);
    game.players[0].money = 100;

    expect(game.purchaseWeapon(0, 'laser')).toBe(false);
    expect(game.players[0].money).toBe(100);
    expect(game.playerWeaponsStock[0].laser).toBe(0);
  });

  it('resets every player stock to the starting loadout', () => {
    const game = new Game();
    startMatch(game);
    game.purchaseWeapon(0, 'tracer');

    game.resetWeaponStock();

    expect(game.playerWeaponsStock[0].tracer).toBe(0);
    expect(game.playerWeaponsStock[0].default).toBe(Infinity);
    expect(game.playerWeaponsStock[1].heavy).toBe(0);
  });
});
