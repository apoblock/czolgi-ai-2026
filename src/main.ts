// Main Entry Point - Handles UI Binding, Input Listeners, and Game Tick Loop

import { gameInstance } from './engine/Game';
import type { GameState } from './engine/Game';
import { Renderer } from './engine/Renderer';
import { WEAPONS } from './engine/Weapons';
import { audio } from './audio';

// DOM Elements
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const screenEffect = document.getElementById('screen-effect') as HTMLDivElement;

// Screens
const lobbyScreen = document.getElementById('lobby-screen') as HTMLDivElement;
const gameHUD = document.getElementById('game-hud') as HTMLDivElement;
const placementOverlay = document.getElementById('placement-overlay') as HTMLDivElement;
const replayIndicator = document.getElementById('replay-indicator') as HTMLDivElement;
const btnSkipReplay = document.getElementById('btn-skip-replay') as HTMLButtonElement;
const shopScreen = document.getElementById('shop-screen') as HTMLDivElement;
const matchOverScreen = document.getElementById('match-over-screen') as HTMLDivElement;
const roundOverScreen = document.getElementById('round-over-screen') as HTMLDivElement;
const roundOverTitle = document.getElementById('round-over-title') as HTMLHeadingElement;
const roundOverMessage = document.getElementById('round-over-message') as HTMLParagraphElement;
const btnContinueRound = document.getElementById('btn-continue-round') as HTMLButtonElement;
const debugCheatsEnabled = import.meta.env.DEV || new URLSearchParams(window.location.search).has('debug');

// Lobby Configuration
const selectPlayers = document.getElementById('setup-players') as HTMLSelectElement;
const selectVehicles = document.getElementById('setup-vehicles') as HTMLSelectElement;
const selectPlacement = document.getElementById('setup-placement') as HTMLSelectElement;
const inputRounds = document.getElementById('setup-rounds') as HTMLInputElement;
const selectMaxTurns = document.getElementById('setup-max-turns') as HTMLSelectElement;
const inputMoney = document.getElementById('setup-money') as HTMLInputElement;
const playersSetupList = document.getElementById('players-setup-list') as HTMLDivElement;
const btnStartGame = document.getElementById('btn-start-game') as HTMLButtonElement;

// Gameplay HUD
const activePlayerText = document.getElementById('hud-active-player') as HTMLSpanElement;
const activeUnitText = document.getElementById('hud-active-unit') as HTMLSpanElement;
const activeHPText = document.getElementById('hud-active-hp') as HTMLSpanElement;
const windText = document.getElementById('hud-wind-text') as HTMLSpanElement;
const windSockCanvas = document.getElementById('wind-sock-canvas') as HTMLCanvasElement;
const turnCountText = document.getElementById('hud-turn-count') as HTMLSpanElement;
const roundCountText = document.getElementById('hud-round-count') as HTMLSpanElement;
const aiStatusText = document.getElementById('hud-ai-status') as HTMLDivElement;

// Gameplay Controls
const sliderAngle = document.getElementById('control-angle') as HTMLInputElement;
const valAngleText = document.getElementById('val-angle') as HTMLSpanElement;
const sliderPower = document.getElementById('control-power') as HTMLInputElement;
const valPowerText = document.getElementById('val-power') as HTMLSpanElement;
const valFuelText = document.getElementById('val-fuel') as HTMLSpanElement;
const btnMoveLeft = document.getElementById('btn-move-left') as HTMLButtonElement;
const btnMoveRight = document.getElementById('btn-move-right') as HTMLButtonElement;

const btnWeaponSelect = document.getElementById('btn-weapon-select') as HTMLButtonElement;
const valWeaponText = document.getElementById('val-weapon') as HTMLSpanElement;
const valWeaponQtyText = document.getElementById('val-weapon-qty') as HTMLSpanElement;
const weaponDropdown = document.getElementById('weapon-dropdown') as HTMLDivElement;

const btnReplayLast = document.getElementById('btn-replay-last') as HTMLButtonElement;
const btnSkipTurn = document.getElementById('btn-skip-turn') as HTMLButtonElement;
const btnQuitMatch = document.getElementById('btn-quit-match') as HTMLButtonElement;
const btnFire = document.getElementById('btn-fire') as HTMLButtonElement;

// Placement Overlay details
const placementPlayerName = document.getElementById('placement-player-name') as HTMLSpanElement;
const placementUnitName = document.getElementById('placement-unit-name') as HTMLSpanElement;
const placementIndex = document.getElementById('placement-index') as HTMLSpanElement;

// Shop / Intermission Details
const shopHeading = document.getElementById('shop-heading') as HTMLHeadingElement;
const shopScoreboard = document.getElementById('shop-scoreboard') as HTMLDivElement;
const shopComputerPurchases = document.getElementById('shop-computer-purchases') as HTMLDivElement;
const shopArmoryHeading = document.getElementById('shop-armory-heading') as HTMLHeadingElement;
const shopArmoryHelp = document.getElementById('shop-armory-help') as HTMLParagraphElement;
const shopPlayersHeader = document.getElementById('shop-players-header') as HTMLDivElement;
const shopItemsGrid = document.getElementById('shop-items-grid') as HTMLDivElement;
const shopActiveBuyerName = document.getElementById('shop-active-buyer-name') as HTMLDivElement;
const btnNextRound = document.getElementById('btn-next-round') as HTMLButtonElement;

// Match Over Details
const matchLeaderboardRows = document.getElementById('match-leaderboard-rows') as HTMLTableSectionElement;
const btnBackLobby = document.getElementById('btn-back-lobby') as HTMLButtonElement;

// Globals
let renderer: Renderer;
let selectedWeaponId: string = 'default';
let mouseX: number = 0; // World x coordinates for placement
let shopActiveBuyerIdx: number = 0; // Track who is buying in the intermission shop

// Setup Renderer
renderer = new Renderer(canvas, gameInstance);

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  gameInstance.camera.viewportWidth = canvas.width;
  gameInstance.camera.viewportHeight = canvas.height;
}
window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// --- LOBBY BUILDER ---
function rebuildLobbyPlayers() {
  const numPlayers = parseInt(selectPlayers.value);
  gameInstance.numPlayersSetting = numPlayers;
  gameInstance.initLobbyPlayers();

  playersSetupList.innerHTML = '';
  
  // Neon colors
  const colors = ['#66fcf1', '#ff00ff', '#ffd700', '#39ff14'];

  gameInstance.players.forEach((player, idx) => {
    const card = document.createElement('div');
    card.className = 'player-setup-card';

    const label = document.createElement('span');
    label.className = 'player-num-tag';
    label.style.color = player.color;
    label.innerText = `P${idx + 1}`;

    const inputName = document.createElement('input');
    inputName.type = 'text';
    inputName.maxLength = 12;
    inputName.value = player.name;
    inputName.addEventListener('input', () => {
      player.name = inputName.value.toUpperCase().trim() || `PLAYER ${idx + 1}`;
    });

    const pickerWrapper = document.createElement('div');
    pickerWrapper.className = 'color-picker-wrapper';

    colors.forEach(color => {
      const dot = document.createElement('div');
      dot.className = 'color-dot';
      dot.dataset.color = color;
      dot.style.backgroundColor = color;
      if (player.color === color) dot.classList.add('selected');

      dot.addEventListener('click', () => {
        if (player.color === color) return;

        audio.playSelect();
        const other = gameInstance.players.find(candidate => candidate.index !== player.index && candidate.color === color);
        if (other) {
          other.color = player.color;
        }
        player.color = color;
        syncLobbyColorAvailability();
      });

      pickerWrapper.appendChild(dot);
    });

    const roleSelect = document.createElement('select');
    roleSelect.innerHTML = [
      '<option value="human">Human</option>',
      '<option value="moron">AI - Moron</option>',
      '<option value="shooter">AI - Shooter</option>',
      '<option value="cyborg">SI - Cyborg</option>',
    ].join('');
    roleSelect.value = player.kind === 'human' ? 'human' : player.aiLevel;

    roleSelect.addEventListener('change', () => {
      if (roleSelect.value === 'human') {
        player.kind = 'human';
        return;
      }
      player.kind = 'computer';
      player.aiLevel = roleSelect.value as 'moron' | 'shooter' | 'cyborg';
    });

    card.appendChild(label);
    card.appendChild(inputName);
    card.appendChild(roleSelect);
    card.appendChild(pickerWrapper);
    playersSetupList.appendChild(card);
  });

  syncLobbyColorAvailability();
}

function syncLobbyColorAvailability() {
  const cards = playersSetupList.querySelectorAll('.player-setup-card');
  cards.forEach((card, idx) => {
    const player = gameInstance.players[idx];
    if (!player) return;

    const label = card.querySelector('.player-num-tag') as HTMLSpanElement | null;
    if (label) label.style.color = player.color;

    card.querySelectorAll('.color-dot').forEach(dotEl => {
      const dot = dotEl as HTMLDivElement;
      const color = dot.dataset.color;
      const takenByOther = gameInstance.players.some(other => other.index !== player.index && other.color === color);
      dot.classList.toggle('selected', player.color === color);
      dot.classList.toggle('taken', takenByOther);
    });
  });
}

selectPlayers.addEventListener('change', rebuildLobbyPlayers);
rebuildLobbyPlayers(); // Init on start

// --- GAMESTATE UI OVERLAYS UPDATES ---
gameInstance.onStateChange = (state: GameState) => {
  // Hide all screens
  lobbyScreen.classList.add('hidden');
  gameHUD.classList.add('hidden');
  placementOverlay.classList.add('hidden');
  replayIndicator.classList.add('hidden');
  btnSkipReplay.classList.add('hidden');
  shopScreen.classList.add('hidden');
  matchOverScreen.classList.add('hidden');
  roundOverScreen.classList.add('hidden');
  screenEffect.classList.remove('replay-active');

  // Trigger state-specific views
  if (state === 'lobby') {
    lobbyScreen.classList.remove('hidden');
  } else if (state === 'placement') {
    placementOverlay.classList.remove('hidden');
    // Ensure terrain draws correctly
    renderer.updateTerrainCanvas();
  } else if (state === 'play') {
    gameHUD.classList.remove('hidden');
    toggleHUDControlsEnabled(!gameInstance.isComputerTurn());
    // Sync HUD inputs with active tank values
    syncHUDControlsFromActiveVehicle();
    renderer.updateTerrainCanvas();
  } else if (state === 'firing') {
    gameHUD.classList.remove('hidden');
    // Disable controls in flight
    toggleHUDControlsEnabled(false);
  } else if (state === 'falling') {
    gameHUD.classList.remove('hidden');
    toggleHUDControlsEnabled(false);
  } else if (state === 'lightning') {
    gameHUD.classList.remove('hidden');
    toggleHUDControlsEnabled(false);
  } else if (state === 'replay') {
    replayIndicator.classList.remove('hidden');
    btnSkipReplay.classList.remove('hidden');
    screenEffect.classList.add('replay-active');
  } else if (state === 'round-over') {
    roundOverScreen.classList.remove('hidden');
    const result = gameInstance.lastRoundResult;
    roundOverTitle.innerText = result?.kind === 'draw' ? 'ROUND DRAW' : 'ROUND OVER';
    roundOverMessage.innerText = result?.message || 'The round has ended.';
    if (result?.kind === 'win' && result.winnerIndex !== null) {
      roundOverTitle.style.color = gameInstance.players[result.winnerIndex].color;
    } else {
      roundOverTitle.style.color = '';
    }
  } else if (state === 'shop') {
    shopScreen.classList.remove('hidden');
    buildShopUI();
  } else if (state === 'match-over') {
    matchOverScreen.classList.remove('hidden');
    buildMatchOverUI();
  }
};
gameInstance.onStateChange(gameInstance.state);

// Sync controls logic
function toggleHUDControlsEnabled(enabled: boolean) {
  sliderAngle.disabled = !enabled;
  sliderPower.disabled = !enabled;
  btnMoveLeft.disabled = !enabled;
  btnMoveRight.disabled = !enabled;
  btnWeaponSelect.disabled = !enabled;
  btnSkipTurn.disabled = !enabled;
  btnFire.disabled = !enabled;
  btnQuitMatch.disabled = false;
  
  // Replay button only active during player turn
  btnReplayLast.disabled = !enabled || (!gameInstance.replayLastShotCache && !gameInstance.lightningReplayCache?.post);
  btnQuitMatch.disabled = false;
  gameHUD.classList.toggle('spectator', gameInstance.isComputerTurn());
}

function syncHUDControlsFromActiveVehicle() {
  const v = gameInstance.activeVehicle;
  if (!v) return;

  // Load the vehicle's last selected weapon
  selectedWeaponId = v.selectedWeaponId || 'default';

  sliderAngle.value = v.cannonAngle.toString();
  valAngleText.innerText = v.cannonAngle.toString();

  sliderPower.value = v.shootingPower.toString();
  valPowerText.innerText = v.shootingPower.toString();

  valFuelText.innerText = v.fuel.toString();

  const fuelItem = document.getElementById('control-item-fuel') as HTMLDivElement;
  if (fuelItem) {
    if (v.type === 'bunker') {
      fuelItem.classList.add('hidden');
    } else {
      fuelItem.classList.remove('hidden');
    }
  }

  // Reset selected weapon if active vehicle doesn't have stock
  if (v.weapons[selectedWeaponId] <= 0) {
    selectedWeaponId = 'default';
    v.selectedWeaponId = 'default';
  }

  updateSelectedWeaponButtonText();
}

function updateSelectedWeaponButtonText() {
  const v = gameInstance.activeVehicle;
  if (!v) return;

  const wDef = WEAPONS[selectedWeaponId];
  valWeaponText.innerText = wDef.name;
  
  const qty = v.weapons[selectedWeaponId];
  valWeaponQtyText.innerText = qty === Infinity ? '∞' : qty.toString();
}

// Populate weapon options dropdown dynamically
function buildWeaponDropdown() {
  const v = gameInstance.activeVehicle;
  if (!v) return;

  weaponDropdown.innerHTML = '';
  
  Object.keys(WEAPONS).forEach(wId => {
    const w = WEAPONS[wId];
    const qty = v.weapons[wId];

    const option = document.createElement('div');
    option.className = 'weapon-option';
    if (qty <= 0) option.classList.add('disabled');

    const nameSpan = document.createElement('span');
    nameSpan.innerText = w.name;

    const qtySpan = document.createElement('span');
    qtySpan.innerText = qty === Infinity ? '∞' : qty.toString();

    option.appendChild(nameSpan);
    option.appendChild(qtySpan);

    option.addEventListener('click', () => {
      audio.playSelect();
      if (qty > 0) {
        selectedWeaponId = wId;
        v.selectedWeaponId = wId;
        updateSelectedWeaponButtonText();
        weaponDropdown.classList.remove('open');
      }
    });

    weaponDropdown.appendChild(option);
  });
}

// Toggle Weapon selection menu
btnWeaponSelect.addEventListener('click', (e) => {
  e.stopPropagation();
  audio.playSelect();
  buildWeaponDropdown();
  weaponDropdown.classList.toggle('open');
});

document.addEventListener('click', () => {
  weaponDropdown.classList.remove('open');
});

// HUD Sliders logic
sliderAngle.addEventListener('input', () => {
  if (gameInstance.isComputerTurn()) return;
  const val = parseInt(sliderAngle.value);
  valAngleText.innerText = val.toString();
  if (gameInstance.activeVehicle) {
    gameInstance.activeVehicle.cannonAngle = val;
    gameInstance.showTurnIndicator = false;
  }
});

sliderPower.addEventListener('input', () => {
  if (gameInstance.isComputerTurn()) return;
  const val = parseInt(sliderPower.value);
  valPowerText.innerText = val.toString();
  if (gameInstance.activeVehicle) {
    gameInstance.activeVehicle.shootingPower = val;
    gameInstance.showTurnIndicator = false;
  }
});

// Fuel Tanks movements
let holdMoveDir: -1 | 1 | 0 = 0;
let holdMoveTimer: number | null = null;

function startHoldMove(dir: -1 | 1) {
  holdMoveDir = dir;
  moveVehicle(dir);
  if (holdMoveTimer !== null) {
    window.clearInterval(holdMoveTimer);
  }
  holdMoveTimer = window.setInterval(() => {
    if (holdMoveDir !== 0) {
      moveVehicle(holdMoveDir);
    }
  }, 50);
}

function stopHoldMove() {
  holdMoveDir = 0;
  if (holdMoveTimer !== null) {
    window.clearInterval(holdMoveTimer);
    holdMoveTimer = null;
  }
}

btnMoveLeft.addEventListener('pointerdown', () => startHoldMove(-1));
btnMoveRight.addEventListener('pointerdown', () => startHoldMove(1));
window.addEventListener('pointerup', stopHoldMove);
window.addEventListener('pointercancel', stopHoldMove);

function moveVehicle(dir: -1 | 1) {
  if (gameInstance.state !== 'play' || !gameInstance.activeVehicle || gameInstance.isComputerTurn()) return;
  gameInstance.showTurnIndicator = false;
  const success = gameInstance.activeVehicle.move(dir, gameInstance.terrain);
  if (success) {
    audio.playSelect();
    renderer.updateTerrainCanvas();
    syncHUDControlsFromActiveVehicle();
  }
}

// Skip Turn action
btnSkipTurn.addEventListener('click', () => {
  if (gameInstance.isComputerTurn()) return;
  audio.playSelect();
  gameInstance.finalizeTurn();
});

// Fire weapon
btnFire.addEventListener('click', () => {
  if (gameInstance.isComputerTurn()) return;
  gameInstance.fireWeapon(selectedWeaponId);
});

// Skip Replay
btnSkipReplay.addEventListener('click', () => {
  audio.playSelect();
  gameInstance.isReplaySkipRequested = true;
});

// Manual Replay trigger
btnReplayLast.addEventListener('click', () => {
  if (gameInstance.isComputerTurn()) return;
  audio.playSelect();
  gameInstance.triggerManualReplay();
});

// Start Campaign Lobby action
btnStartGame.addEventListener('click', () => {
  audio.playBuy();

  // Apply settings
  gameInstance.vehiclesPerPlayerSetting = parseInt(selectVehicles.value);
  gameInstance.placementTypeSetting = selectPlacement.value as 'random' | 'manual';
  gameInstance.totalRoundsSetting = parseInt(inputRounds.value);
  gameInstance.maxTurnsSetting = parseInt(selectMaxTurns.value);
  
  const cash = parseInt(inputMoney.value);
  gameInstance.startingMoneySetting = cash;
  
  // Re-sync starting cash
  for (const player of gameInstance.players) {
    player.money = cash;
    player.score = 0;
    player.wins = 0;
  }

  // Clear player stock
  for (let i = 0; i < 4; i++) {
    gameInstance.playerWeaponsStock[i] = {
      default: Infinity,
      heavy: 0,
      tracer: 0,
      gleba: 0,
      laser: 0,
      cluster: 0
    };
  }

  gameInstance.startCampaign();
});

// Return to lobby
btnBackLobby.addEventListener('click', () => {
  audio.playSelect();
  gameInstance.resetCampaign();
});

btnContinueRound.addEventListener('click', () => {
  audio.playSelect();
  gameInstance.continueAfterRoundResult();
});

btnQuitMatch.addEventListener('click', () => {
  audio.playSelect();
  stopHoldMove();
  gameInstance.resetCampaign();
});

// Update standard HUD overlays text
gameInstance.onUIUpdate = () => {
  if (gameInstance.state === 'play' || gameInstance.state === 'firing' || gameInstance.state === 'falling' || gameInstance.state === 'lightning') {
    const v = gameInstance.activeVehicle;
    if (v) {
      const activePlayer = gameInstance.players[v.playerIndex];
      activePlayerText.innerText = activePlayer.name;
      activePlayerText.style.color = activePlayer.color;
      activeUnitText.innerText = v.type.toUpperCase();
      activeHPText.innerText = `${v.health}/${v.maxHealth}`;

      const valEnergy = document.getElementById('val-energy') as HTMLSpanElement;
      const hudEnergyBar = document.getElementById('hud-energy-bar') as HTMLDivElement;
      const hpPercent = Math.round((v.health / v.maxHealth) * 100);
      if (valEnergy) valEnergy.innerText = hpPercent.toString();
      if (hudEnergyBar) {
        hudEnergyBar.style.width = `${hpPercent}%`;
        hudEnergyBar.style.backgroundColor = hpPercent > 50 ? '#14FF39' : hpPercent > 25 ? '#FFAA00' : '#FF0055';
      }
    }

    windText.innerText = `${Math.abs(gameInstance.wind)} ${gameInstance.wind === 0 ? 'CALM' : gameInstance.wind < 0 ? 'LEFT' : 'RIGHT'}`;


    const turnsMax = gameInstance.maxTurnsSetting;
    turnCountText.innerText = `${gameInstance.currentTurnCount}/${turnsMax === 0 ? '∞' : turnsMax}`;
    roundCountText.innerText = `${gameInstance.currentRound}/${gameInstance.totalRoundsSetting}`;
    if (aiStatusText) aiStatusText.innerText = gameInstance.aiStatusText;
    if (gameInstance.state === 'play') {
      toggleHUDControlsEnabled(!gameInstance.isComputerTurn());
      syncHUDControlsFromActiveVehicle();
    }
  } else if (gameInstance.state === 'placement') {
    const currentPl = gameInstance.placementList[gameInstance.currentPlacementIdx];
    if (currentPl) {
      const player = gameInstance.players[currentPl.playerIndex];
      placementPlayerName.innerText = player.name;
      placementPlayerName.style.color = player.color;
      placementUnitName.innerText = currentPl.vehicleType.toUpperCase();
      
      const totalPlacements = gameInstance.placementList.length;
      placementIndex.innerText = `${gameInstance.currentPlacementIdx + 1}/${totalPlacements}`;
    }
  }
};

// --- INTERMISSION SHOP ---
function nextHumanBuyer(fromIdx: number): number {
  for (let idx = fromIdx; idx < gameInstance.players.length; idx++) {
    if (gameInstance.players[idx].kind !== 'computer') return idx;
  }
  return gameInstance.players.length;
}

const SHOP_PURCHASE_LABELS: Record<string, string> = {
  tracer: 'tracer shell',
  heavy: 'heavy warhead',
  cluster: 'cluster bomb',
  laser: 'neon laser',
  gleba: 'gleba',
};

function renderComputerShopPurchases() {
  const rows = gameInstance.computerShopPurchases;
  if (!shopComputerPurchases) return;

  if (rows.length === 0) {
    shopComputerPurchases.classList.add('hidden');
    shopComputerPurchases.innerHTML = '';
    return;
  }

  shopComputerPurchases.classList.remove('hidden');
  shopComputerPurchases.innerHTML = rows.map(row => {
    const player = gameInstance.players[row.playerIndex];
    const bought = row.purchases.length === 0
      ? 'nothing'
      : row.purchases.map(item => `+${item.count} ${SHOP_PURCHASE_LABELS[item.weaponId] || item.weaponId}`).join(', ');
    return `<div class="shop-computer-purchase" style="color: ${player?.color || '#fff'}">P${row.playerIndex + 1} ${row.name}: ${bought}</div>`;
  }).join('');
}

function setShopBuyerControlsVisible(visible: boolean) {
  shopPlayersHeader.classList.toggle('hidden', !visible);
  shopItemsGrid.classList.toggle('hidden', !visible);
  btnNextRound.classList.toggle('hidden', !visible);
  shopArmoryHeading?.classList.toggle('hidden', !visible);
  shopArmoryHelp?.classList.toggle('hidden', !visible);
  const buyerBlock = shopActiveBuyerName.parentElement?.parentElement;
  if (buyerBlock) buyerBlock.classList.toggle('hidden', !visible);
}

function buildShopUI() {
  shopActiveBuyerIdx = nextHumanBuyer(0);
  const openingShop = gameInstance.vehicles.length === 0;
  shopHeading.innerText = openingShop ? 'GEAR UP' : 'ROUND OVER';
  renderComputerShopPurchases();
  if (shopActiveBuyerIdx >= gameInstance.players.length) {
    setShopBuyerControlsVisible(false);
    shopScoreboard.innerHTML = '';
    return;
  }
  setShopBuyerControlsVisible(true);
  
  // Render scoreboard
  shopScoreboard.innerHTML = `
    <table class="leaderboard-table">
      <thead>
        <tr>
          <th>Player</th>
          <th>Wins</th>
          <th>Round Money</th>
          <th>Total Cash</th>
        </tr>
      </thead>
      <tbody>
        ${gameInstance.players.map(p => `
          <tr style="color: ${p.color};">
            <td>${p.name}</td>
            <td>${p.wins}</td>
            <td>$${p.score}</td>
            <td>$${p.money}</td>
          </tr>
        `).join('')}
      </tbody>
    </table>
  `;

  // Draw hotseat tabs
  buildShopTabs();
  // Draw catalog
  buildShopCatalog();
}

function buildShopTabs() {
  shopPlayersHeader.innerHTML = '';
  gameInstance.players.forEach((p, idx) => {
    if (p.kind === 'computer') return;
    const tab = document.createElement('div');
    tab.className = 'shop-player-tab';
    if (idx === shopActiveBuyerIdx) tab.classList.add('active');
    tab.style.color = p.color;

    const name = document.createElement('div');
    name.innerText = p.name;

    const money = document.createElement('div');
    money.className = 'shop-player-money';
    money.innerText = `$${p.money}`;

    tab.appendChild(name);
    tab.appendChild(money);

    tab.addEventListener('click', () => {
      audio.playSelect();
      shopActiveBuyerIdx = idx;
      // Rebuild tabs & catalog
      buildShopTabs();
      buildShopCatalog();
    });

    shopPlayersHeader.appendChild(tab);
  });

  const activeBuyer = gameInstance.players[shopActiveBuyerIdx];
  shopActiveBuyerName.innerText = activeBuyer.name;
  shopActiveBuyerName.style.color = activeBuyer.color;

  // Change next button text based on buyer
  if (nextHumanBuyer(shopActiveBuyerIdx + 1) >= gameInstance.players.length) {
    btnNextRound.innerText = gameInstance.vehicles.length === 0 ? 'Start Round' : 'Ready for Next Round';
  } else {
    btnNextRound.innerText = 'Next Buyer';
  }
}

function buildShopCatalog() {
  shopItemsGrid.innerHTML = '';
  
  const buyer = gameInstance.players[shopActiveBuyerIdx];
  const buyerStock = gameInstance.playerWeaponsStock[buyer.index];

  Object.keys(WEAPONS).forEach(wId => {
    const w = WEAPONS[wId];
    if (wId === 'default') return; // Default weapon is free/unlimited

    const card = document.createElement('div');
    card.className = 'shop-item-card';

    const name = document.createElement('div');
    name.className = 'shop-item-name';
    name.innerText = w.name;

    const desc = document.createElement('div');
    desc.className = 'shop-item-desc';
    desc.innerText = w.description;

    const footer = document.createElement('div');
    footer.className = 'shop-item-footer';

    const price = document.createElement('div');
    price.className = 'shop-item-price';
    price.innerText = `$${w.cost}`;

    const inventory = document.createElement('div');
    inventory.className = 'shop-item-inventory';
    inventory.innerText = `Stock: ${buyerStock[wId] || 0}`;

    const buyBtn = document.createElement('button');
    buyBtn.className = 'shop-item-buy';
    buyBtn.innerText = 'Buy';
    
    // Disable if not enough money
    if (buyer.money < w.cost) {
      buyBtn.disabled = true;
    }

    buyBtn.addEventListener('click', () => {
      buyer.money -= w.cost;
      buyerStock[wId] = (buyerStock[wId] || 0) + 1;
      
      audio.playBuy();

      // Refresh catalog and tabs
      buildShopTabs();
      buildShopCatalog();
    });

    footer.appendChild(price);
    footer.appendChild(inventory);
    footer.appendChild(buyBtn);

    card.appendChild(name);
    card.appendChild(desc);
    card.appendChild(footer);

    shopItemsGrid.appendChild(card);
  });
}

btnNextRound.addEventListener('click', () => {
  audio.playSelect();
  const nextBuyer = nextHumanBuyer(shopActiveBuyerIdx + 1);
  if (nextBuyer < gameInstance.players.length) {
    shopActiveBuyerIdx = nextBuyer;
    buildShopTabs();
    buildShopCatalog();
  } else {
    gameInstance.closeShopAndStart();
  }
});

// --- MATCH OVER / FINAL SCOREBOARD ---
function buildMatchOverUI() {
  matchLeaderboardRows.innerHTML = '';
  
  // Sort players by total wins (first tiebreaker), then total cash/score
  const sortedPlayers = [...gameInstance.players].sort((a, b) => {
    if (b.wins !== a.wins) return b.wins - a.wins;
    return b.score - a.score;
  });

  sortedPlayers.forEach((p, idx) => {
    const row = document.createElement('tr');
    row.style.color = p.color;
    if (idx === 0) row.className = 'leaderboard-row-highlight';

    const rankTd = document.createElement('td');
    rankTd.innerText = (idx + 1).toString();

    const nameTd = document.createElement('td');
    nameTd.innerText = p.name;
    if (idx === 0) nameTd.innerHTML += ' 👑';

    const scoreTd = document.createElement('td');
    scoreTd.innerText = `$${p.score}`;

    const statusTd = document.createElement('td');
    statusTd.innerText = `${p.wins} Wins`;

    row.appendChild(rankTd);
    row.appendChild(nameTd);
    row.appendChild(scoreTd);
    row.appendChild(statusTd);
    matchLeaderboardRows.appendChild(row);
  });
}

// --- MOUSE CLICKS ON CANVAS FOR PLACEMENT ---
canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  const screenX = e.clientX - rect.left;
  const screenY = e.clientY - rect.top;
  
  // Map screen mouse coordinates to world coordinates via camera!
  const worldPt = gameInstance.camera.screenToWorld(screenX, screenY);
  mouseX = Math.max(10, Math.min(gameInstance.width - 10, worldPt.x));
});

canvas.addEventListener('click', (e) => {
  // Unlock audio context on first screen click
  audio.playSelect();

  if (gameInstance.state !== 'placement') return;

  const rect = canvas.getBoundingClientRect();
  const screenX = e.clientX - rect.left;
  const screenY = e.clientY - rect.top;

  const worldPt = gameInstance.camera.screenToWorld(screenX, screenY);
  const clickX = Math.max(10, Math.min(gameInstance.width - 10, worldPt.x));

  gameInstance.placeVehicleManual(clickX);
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();

  const camera = gameInstance.camera;
  const zoomFactor = 0.12;
  let newZoom = camera.targetZoom;

  if (e.deltaY < 0) {
    // Zoom in
    newZoom = Math.min(3.0, camera.targetZoom + zoomFactor);
  } else {
    // Zoom out
    newZoom = Math.max(0.5, camera.targetZoom - zoomFactor);
  }

  camera.targetZoom = newZoom;
}, { passive: false });

// --- FLOATING SCOREBOARD LOGGER LOGIC ---
gameInstance.onShowScoreboard = (reports) => {
  // Combat text spawns in-game directly above vehicles (handled by spawnCombatTextForReports).
  // But we can also log hits/kills to console or console overlay if desired!
  reports.forEach(r => {
    if (r.killed) {
      console.log(`[Combat] ${r.playerName}'s unit was destroyed!`);
    } else {
      console.log(`[Combat] ${r.playerName} took ${r.damageDealt} damage.`);
    }
  });
};

// --- KEYBOARD LISTENERS FOR HOTKEYS ---
document.addEventListener('keydown', (e) => {
  if (gameInstance.state !== 'play' || !gameInstance.activeVehicle || gameInstance.isComputerTurn()) return;

  // Clear turn indicator arrow when any control key is pressed
  gameInstance.showTurnIndicator = false;

  // Stop default behaviors of gaming keys in browser (scrolling, search)
  if (['w', 'W', 's', 'S', 'a', 'A', 'd', 'D', 'q', 'Q', 'e', 'E', ' '].includes(e.key)) {
    e.preventDefault();
  }

  const v = gameInstance.activeVehicle;
  
  switch (e.key) {
    case 'a':
    case 'A':
      // Move left (Tank only)
      if (v.type === 'tank' && !e.repeat) {
        startHoldMove(-1);
      }
      break;
    case 'd':
    case 'D':
      // Move right (Tank only)
      if (v.type === 'tank' && !e.repeat) {
        startHoldMove(1);
      }
      break;
    case 'q':
    case 'Q':
      // Cannon angle left (decrease angle)
      v.cannonAngle = Math.max(-90, v.cannonAngle - 2);
      sliderAngle.value = v.cannonAngle.toString();
      valAngleText.innerText = v.cannonAngle.toString();
      break;
    case 'e':
    case 'E':
      // Cannon angle right (increase angle)
      v.cannonAngle = Math.min(90, v.cannonAngle + 2);
      sliderAngle.value = v.cannonAngle.toString();
      valAngleText.innerText = v.cannonAngle.toString();
      break;
    case 'w':
    case 'W':
      // Adjust Power Up
      v.shootingPower = Math.min(100, v.shootingPower + 1);
      sliderPower.value = v.shootingPower.toString();
      valPowerText.innerText = v.shootingPower.toString();
      break;
    case 's':
    case 'S':
      // Adjust Power Down
      v.shootingPower = Math.max(10, v.shootingPower - 1);
      sliderPower.value = v.shootingPower.toString();
      valPowerText.innerText = v.shootingPower.toString();
      break;
    case ' ':
      // Spacebar shoots!
      gameInstance.fireWeapon(selectedWeaponId);
      break;
    case 'g':
    case 'G':
      if (!debugCheatsEnabled) break;
      // CHEAT / DEBUG MODE: Grant infinite cash, weapons
      audio.playBuy();
      const currentActivePlayer = gameInstance.players[v.playerIndex];
      currentActivePlayer.money += 10000;
      
      Object.keys(WEAPONS).forEach(wId => {
        gameInstance.playerWeaponsStock[currentActivePlayer.index][wId] = (gameInstance.playerWeaponsStock[currentActivePlayer.index][wId] || 0) + 5;
      });
      syncHUDControlsFromActiveVehicle();
      console.log("[Cheat Activated] Added cash & weapons.");
      
      // Floating indicator
      gameInstance.particles.spawnText(v.x, v.y - 30, 'DEBUG CODES UNLOCKED', '#39ff14');
      break;
  }
});

document.addEventListener('keyup', (e) => {
  if (['a', 'A', 'd', 'D'].includes(e.key)) {
    stopHoldMove();
  }
});

function drawWindSock(canvas: HTMLCanvasElement, wind: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Clear background
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const px = 50;
  const py = 6;

  // Draw vertical pole
  ctx.strokeStyle = '#8b949e';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, 36);
  ctx.stroke();

  // Draw pole cap ball
  ctx.fillStyle = '#ffcc00';
  ctx.beginPath();
  ctx.arc(px, py, 3.5, 0, Math.PI * 2);
  ctx.fill();

  // Calculate wind sleeve physics & angles
  // wind ranges from -100 to 100
  // Gravity force pulls it straight down (90 deg), wind forces push it horizontally
  const windForce = wind * 0.08; // scale wind factor
  const gravityForce = 2.0;

  // Basic orientation angle
  const angle = Math.atan2(gravityForce, windForce);

  // Time-based wave effect
  const time = performance.now() * 0.01;
  const windSpeed = Math.abs(wind);
  const waveFreq = 0.1 + windSpeed * 0.15;
  const waveAmp = (windSpeed / 100) * 0.22;

  // Generate joint segments
  const numSegments = 4;
  const segmentLength = 7;
  const radiusList = [6, 5, 4, 3, 2];

  const joints: { x: number; y: number; px: number; py: number }[] = [];

  // Init start joint
  const startAngle = angle + Math.sin(time * waveFreq) * waveAmp;
  const px0 = -Math.sin(startAngle) * radiusList[0];
  const py0 = Math.cos(startAngle) * radiusList[0];
  joints.push({ x: px, y: py, px: px0, py: py0 });

  let cx = px;
  let cy = py;

  for (let i = 1; i <= numSegments; i++) {
    const segmentAngle = angle + Math.sin(time * waveFreq - i * 0.8) * waveAmp;
    cx += Math.cos(segmentAngle) * segmentLength;
    cy += Math.sin(segmentAngle) * segmentLength;

    const perpAngle = segmentAngle;
    const pxI = -Math.sin(perpAngle) * radiusList[i];
    const pyI = Math.cos(perpAngle) * radiusList[i];

    joints.push({ x: cx, y: cy, px: pxI, py: pyI });
  }

  // Draw segments
  for (let i = 0; i < numSegments; i++) {
    const j1 = joints[i];
    const j2 = joints[i + 1];

    ctx.fillStyle = i % 2 === 0 ? '#ff5500' : '#ffffff'; // Orange & White stripes

    ctx.beginPath();
    ctx.moveTo(j1.x + j1.px, j1.y + j1.py);
    ctx.lineTo(j2.x + j2.px, j2.y + j2.py);
    ctx.lineTo(j2.x - j2.px, j2.y - j2.py);
    ctx.lineTo(j1.x - j1.px, j1.y - j1.py);
    ctx.closePath();
    ctx.fill();
  }

  // Draw mouth hoop ring
  const j0 = joints[0];
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(j0.x + j0.px, j0.y + j0.py);
  ctx.lineTo(j0.x - j0.px, j0.y - j0.py);
  ctx.stroke();
}

// --- MAIN LOOP ---
let lastTime = performance.now();

function gameTick(time: number) {
  const dt = (time - lastTime) / 1000;
  lastTime = time;

  // 1. Update Game Engine
  gameInstance.update(dt);

  // Draw windsock
  if (windSockCanvas) {
    drawWindSock(windSockCanvas, gameInstance.wind);
  }

  // Keep the destructible terrain bitmap in sync every frame.
  renderer.updateTerrainCanvas();

  // 3. Render frame
  renderer.render(mouseX);

  requestAnimationFrame(gameTick);
}

// Start loop
requestAnimationFrame(gameTick);
