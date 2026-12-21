import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubAudio } from './helpers';
import { Game } from '../src/engine/Game';
import { ActiveMissile } from '../src/engine/Weapons';

describe('cluster bomb', () => {
  beforeEach(() => {
    stubAudio();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('launches sub-munitions with 25% more scatter range', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 1;
    game.placementTypeSetting = 'random';
    game.initLobbyPlayers();
    game.startCampaign();
    game.closeShopAndStart();

    vi.spyOn(Math, 'random').mockReturnValue(0);

    const missile = new ActiveMissile(400, 200, 0, 0, 'cluster', game.vehicles[0].id);
    game.triggerExplosion(missile);

    const subs = game.missiles.filter(m => m.isSubMunition);
    expect(subs).toHaveLength(5);

    const previousSpeed = (100 + 0 * 80) * 0.7;
    const expectedSpeed = previousSpeed * 1.25;
    for (const sub of subs) {
      expect(Math.hypot(sub.vx, sub.vy)).toBeCloseTo(expectedSpeed);
    }
  });
});
