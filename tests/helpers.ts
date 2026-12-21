import { vi } from 'vitest';
import { Game } from '../src/engine/Game';

export function stubAudio() {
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

export function startMatch(
  game: Game,
  options: {
    vehiclesPerPlayer?: number;
    totalRounds?: number;
    lightningChance?: number;
    closeShop?: boolean;
  } = {}
) {
  game.numPlayersSetting = 2;
  game.vehiclesPerPlayerSetting = options.vehiclesPerPlayer ?? 2;
  game.totalRoundsSetting = options.totalRounds ?? 2;
  game.maxTurnsSetting = 0;
  game.placementTypeSetting = 'random';
  game.lightningChance = options.lightningChance ?? 0;
  game.initLobbyPlayers();
  game.startCampaign();
  if (options.closeShop !== false && game.state === 'shop') {
    game.closeShopAndStart();
  }
}
