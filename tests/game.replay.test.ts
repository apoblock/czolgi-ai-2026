import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/engine/Game';
import { ActiveMissile } from '../src/engine/Weapons';

function stubAudio() {
  vi.stubGlobal('AudioContext', class {
    state = 'running';
    currentTime = 0;
    destination = {};
    sampleRate = 44100;
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {}, linearRampToValueAtTime() {} },
        connect() {},
        start() {},
        stop() {},
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
          linearRampToValueAtTime() {},
        },
        connect() {},
      };
    }
    createBuffer() {
      return { getChannelData: () => new Float32Array(8) };
    }
    createBufferSource() {
      return { buffer: null, connect() {}, start() {}, stop() {} };
    }
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    }
    resume() {}
  });
}

function startMatch(game: Game) {
  game.numPlayersSetting = 2;
  game.vehiclesPerPlayerSetting = 2;
  game.totalRoundsSetting = 2;
  game.maxTurnsSetting = 0;
  game.placementTypeSetting = 'random';
  game.lightningChance = 0;
  game.initLobbyPlayers();
  game.startCampaign();
  game.closeShopAndStart();
}

function settle(game: Game) {
  game.state = 'falling';
  game.isTerrainFalling = true;
  game.isVehiclesFalling = false;
  for (let i = 0; i < 500; i++) {
    game.simulateGravityAndFalls(1 / 60);
    if (game.state !== 'falling') break;
  }
}

function finishReplay(game: Game) {
  for (let i = 0; i < 200; i++) {
    if (game.state !== 'replay') break;
    game.isReplaySkipRequested = true;
    if (game.isWeatherReplay) game.advanceWeatherReplay(0.05);
    else game.updateReplay(0.05);
  }
}

function fireAt(game: Game, targetX: number, targetY: number) {
  const shooter = game.activeVehicle!;
  game.preShotState = game.saveState();
  game.recordedFrames = [{ missiles: [{ id: 'm1', x: targetX, y: targetY, weaponId: 'default' }] }];
  game.recordedEvents = [];
  game.shouldTriggerAutoReplay = false;
  game.resolvingWeather = false;
  game.triggerExplosion(new ActiveMissile(targetX, targetY - 4, 0, 0, 'default', shooter.id));
}

describe('shot replay after lightning', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('keeps the missile replay after a later lightning kill', () => {
    const game = new Game();
    startMatch(game);

    const shooter = game.activeVehicle!;
    const target = game.vehicles.find(v => v.playerIndex !== shooter.playerIndex && v.type === 'tank')!;
    fireAt(game, target.x, target.y);
    game.lightningChance = 1;
    settle(game);
    if (game.state === 'replay') finishReplay(game);

    const shotEvents = game.replayLastShotCache!.events.map(event => ({ ...event }));
    const shotPostHp = game.replayLastShotCache!.post.vehicles.find(v => v.id === target.id)!.state.health;
    expect(shotPostHp).toBeGreaterThan(0);
    expect(game.replayLastShotCache!.post.vehicles.find(v => v.id === target.id)!.state.destroyed).toBe(false);
    expect(game.state).toBe('lightning');

    const victim = game.vehicles.find(v => v.id === target.id)!;
    if (!victim.destroyed) {
      const damageDealt = victim.health;
      victim.health = 0;
      victim.destroyed = true;
      game.applyLightningDamage([{
        vehicleId: victim.id,
        playerName: victim.playerName,
        damageDealt,
        killed: true,
        fallDamage: false,
      }]);
    }
    for (let i = 0; i < 40; i++) {
      game.simulateLightning(0.02);
      if (game.state !== 'lightning') break;
    }
    settle(game);

    expect(game.replayLastShotCache!.events).toEqual(shotEvents);
    expect(game.replayLastShotCache!.post.vehicles.find(v => v.id === target.id)!.state.health).toBe(shotPostHp);
    expect(game.replayLastShotCache!.post.vehicles.find(v => v.id === target.id)!.state.destroyed).toBe(false);
    expect(game.lastReplayKind).toBe('shot');
    expect(game.state).toBe('replay');
    expect(game.isWeatherReplay).toBe(false);
    expect(game.recordedEvents).toEqual(shotEvents);

    finishReplay(game);
    expect(game.vehicles.find(v => v.id === target.id)!.destroyed).toBe(true);

    if (game.state === 'play') {
      game.triggerManualReplay();
      expect(game.isWeatherReplay).toBe(false);
      expect(game.recordedEvents).toEqual(shotEvents);
      finishReplay(game);
      expect(game.vehicles.find(v => v.id === target.id)!.destroyed).toBe(true);
    }
  });

  it('replays lightning when the storm is the kill and no shot was fired', () => {
    const game = new Game();
    startMatch(game);
    game.lightningChance = 1;

    const victim = game.vehicles.find(v => v.playerIndex !== game.activeVehicle!.playerIndex && v.type === 'tank')!;
    game.finalizeTurn();
    expect(game.state).toBe('lightning');

    if (!victim.destroyed) {
      const damageDealt = victim.health;
      victim.health = 0;
      victim.destroyed = true;
      game.applyLightningDamage([{
        vehicleId: victim.id,
        playerName: victim.playerName,
        damageDealt,
        killed: true,
        fallDamage: false,
      }]);
    }

    for (let i = 0; i < 40; i++) {
      game.simulateLightning(0.02);
      if (game.state !== 'lightning') break;
    }
    settle(game);

    expect(game.lastReplayKind).toBe('lightning');
    expect(game.state).toBe('replay');
    expect(game.isWeatherReplay).toBe(true);

    finishReplay(game);
    expect(game.vehicles.find(v => v.id === victim.id)!.destroyed).toBe(true);
  });

  it('hides the missile and trail after the replay hit', () => {
    const game = new Game();
    game.state = 'replay';
    game.recordedFrames = [
      { missiles: [{ id: 'm1', x: 40, y: 40, weaponId: 'default' }] },
      { missiles: [{ id: 'm1', x: 90, y: 70, weaponId: 'default' }] },
    ];

    game.replayFrameIdx = 1;
    expect(game.getReplayMissilesToDraw()).toEqual([
      { id: 'm1', x: 90, y: 70, weaponId: 'default' },
    ]);

    game.replayFrameIdx = 2;
    game.replayEventsTriggered = true;
    expect(game.getReplayMissilesToDraw()).toEqual([]);
  });
});
