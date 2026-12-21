import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Game } from '../src/engine/Game';
import { Camera } from '../src/engine/Camera';
import { Terrain } from '../src/engine/Terrain';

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

function startMatch(game: Game, vehiclesPerPlayer = 2) {
  game.numPlayersSetting = 2;
  game.vehiclesPerPlayerSetting = vehiclesPerPlayer;
  game.totalRoundsSetting = 2;
  game.maxTurnsSetting = 0;
  game.placementTypeSetting = 'random';
  game.initLobbyPlayers();
  game.startCampaign();
  game.closeShopAndStart();
}

describe('P1 match rules', () => {
  beforeEach(() => {
    stubAudio();
  });

  it('shows a round-over banner before the shop', () => {
    const game = new Game();
    startMatch(game);

    game.finalizeRound(new Set([0]));

    expect(game.state).toBe('round-over');
    expect(game.lastRoundResult?.kind).toBe('win');
    expect(game.lastRoundResult?.winnerIndex).toBe(0);

    game.continueAfterRoundResult();
    expect(game.state).toBe('shop');
  });

  it('awards surviving vehicles on a turn-cap draw', () => {
    const game = new Game();
    startMatch(game);
    game.maxTurnsSetting = 1;
    game.currentTurnCount = 0;

    const moneyBefore = game.players.map(p => p.money);
    game.finalizeTurn();

    expect(game.lastRoundResult?.kind).toBe('draw');
    expect(game.state).toBe('round-over');
    expect(game.players[0].money).toBeGreaterThan(moneyBefore[0]);
    expect(game.players[1].money).toBeGreaterThan(moneyBefore[1]);
    expect(game.players[0].wins).toBe(0);
  });

  it('rejects manual placement that overlaps another vehicle', () => {
    const game = new Game();
    game.numPlayersSetting = 2;
    game.vehiclesPerPlayerSetting = 1;
    game.placementTypeSetting = 'manual';
    game.initLobbyPlayers();
    game.startCampaign();
    game.closeShopAndStart();

    game.placeVehicleManual(400);
    expect(game.vehicles).toHaveLength(1);

    game.placeVehicleManual(410);
    expect(game.vehicles).toHaveLength(1);
    expect(game.state).toBe('placement');
  });

  it('keeps randomly placed vehicles from overlapping', () => {
    const game = new Game();
    startMatch(game, 3);

    for (let i = 0; i < game.vehicles.length; i++) {
      for (let j = i + 1; j < game.vehicles.length; j++) {
        expect(Math.abs(game.vehicles[i].x - game.vehicles[j].x)).toBeGreaterThanOrEqual(80);
      }
    }
  });

  it('alternates tanks and bunkers when a player has three vehicles', () => {
    const game = new Game();
    startMatch(game, 3);

    const types = game.vehicles
      .filter(v => v.playerIndex === 0)
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(v => v.type);

    expect(types).toEqual(['tank', 'bunker', 'tank']);
  });

  it('records lightning so a weather replay can play the storm', () => {
    const game = new Game();
    startMatch(game);
    game.lightningChance = 1;
    game.finalizeTurn();

    expect(game.state).toBe('lightning');
    expect(game.lightningReplayCache).not.toBeNull();
    expect(game.lightningReplayCache!.points.length).toBeGreaterThan(1);
  });

  it('keeps the same wind until the next round starts', () => {
    const game = new Game();
    startMatch(game);

    const roundWind = game.wind;
    game.advanceToNextTurn();
    expect(game.wind).toBe(roundWind);

    game.advanceToNextTurn();
    expect(game.wind).toBe(roundWind);

    game.finalizeRound(new Set([0]));
    game.continueAfterRoundResult();
    game.closeShopAndStart();

    expect(game.currentRound).toBe(2);
    expect(game.state).toBe('play');
  });

  it('clears camera shake when asked to stop', () => {
    const camera = new Camera(800, 600, 1200, 600);
    camera.shake(12);
    camera.shake(0);
    expect(camera.shakeIntensity).toBe(0);
  });
});

describe('P1 terrain collapse', () => {
  it('drops unsupported dirt by a few pixels instead of packing the whole column at once', () => {
    const terrain = new Terrain(20, 40);
    terrain.grid.fill(0);

    terrain.grid[10 * terrain.width + 5] = Terrain.COLORS.DIRT;
    for (let y = 30; y < 40; y++) {
      terrain.grid[y * terrain.width + 5] = Terrain.COLORS.ROCK;
    }

    const moved = terrain.applyGravity();
    expect(moved).toBe(true);
    expect(terrain.getPixel(5, 10)).toBe(0);
    expect(terrain.getPixel(5, 11)).not.toBe(0);
    expect(terrain.getPixel(5, 29)).toBe(0);
  });
});
