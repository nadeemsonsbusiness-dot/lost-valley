
/* =========================================
   LOST VALLEY — THE ADVENTURE
   NADEEM & SONS
   GAME.JS — PART 1/5
========================================= */

/* ---------- GAME SETTINGS ---------- */

"use strict";

const GAME_NAME = "LOST VALLEY";
const TOTAL_LEVELS = 7;
const STARTING_HEARTS = 3;
const WORLD_LENGTH = 4200;

const PLAYER_WIDTH = 34;
const PLAYER_HEIGHT = 58;

const GRAVITY = 0.58;
const JUMP_POWER = -12.5;
const PLAYER_SPEED = 4.2;

const LEVEL_NAMES = [
  "GREEN VALLEY",
  "ANCIENT RUINS",
  "FROZEN MOUNTAIN",
  "SHADOW FOREST",
  "DESERT KINGDOM",
  "VOLCANO PATH",
  "FINAL TRIAL"
];

const BOSS_LEVELS = [3, 4, 7];

/* ---------- DOM SHORTCUT ---------- */

const $ = (id) => document.getElementById(id);

const screens = {
  entry: $("entryScreen"),
  home: $("homeScreen"),
  levels: $("levelsScreen"),
  characters: $("charactersScreen"),
  shop: $("shopScreen"),
  coins: $("coinsScreen"),
  missions: $("missionsScreen"),
  game: $("gameScreen"),
  pause: $("pauseScreen"),
  loss: $("lossScreen"),
  win: $("winScreen")
};

const canvas = $("gameCanvas");
const ctx = canvas.getContext("2d");

/* ---------- SAVE DATA ---------- */

function loadData(key, fallback) {
  try {
    const saved = localStorage.getItem(key);
    return saved ? JSON.parse(saved) : fallback;
  } catch (error) {
    return fallback;
  }
}

function saveData(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (error) {
    console.warn("Save failed:", error);
  }
}

const defaultPlayerData = {
  coins: 0,
  unlockedLevel: 1,
  selectedCharacter: 0,
  unlockedCharacters: [0],
  unlockedOutfits: [],
  selectedOutfit: -1,
  unlockedSkills: []
};

let playerData = {
  ...defaultPlayerData,
  ...loadData("lostValleyPlayerData", {})
};

if (!Array.isArray(playerData.unlockedCharacters)) {
  playerData.unlockedCharacters = [0];
}

if (!Array.isArray(playerData.unlockedOutfits)) {
  playerData.unlockedOutfits = [];
}

if (!Array.isArray(playerData.unlockedSkills)) {
  playerData.unlockedSkills = [];
}

playerData.coins = Math.max(0, Number(playerData.coins) || 0);
playerData.unlockedLevel = Math.max(
  1,
  Math.min(TOTAL_LEVELS, Number(playerData.unlockedLevel) || 1)
);

function savePlayerData() {
  saveData("lostValleyPlayerData", playerData);
}

/* ---------- GAME VARIABLES ---------- */

let currentLevel = 1;
let gameRunning = false;
let gamePaused = false;
let gameOver = false;

let totalCoinsCollected = 0;
let levelCoinsCollected = 0;

let hearts = STARTING_HEARTS;

let animationFrame = null;
let lastTime = 0;

let canvasWidth = 0;
let canvasHeight = 0;
let cameraX = 0;

let player = null;
let platforms = [];
let gameCoins = [];
let enemies = [];
let boss = null;

let keys = {
  left: false,
  right: false
};

let jumpPressed = false;
let sessionMissionRecorded = false;

/* ---------- COIN SYSTEM ---------- */

function updateCoinDisplays() {
  const ids = [
    "homeCoins",
    "levelCoins",
    "characterCoins",
    "shopCoins",
    "coinsBalance",
    "missionCoins"
  ];

  ids.forEach(id => {
    const element = $(id);
    if (element) {
      element.textContent = playerData.coins.toLocaleString();
    }
  });
}

function addCoins(amount) {
  amount = Math.max(0, Math.floor(Number(amount) || 0));

  playerData.coins += amount;

  savePlayerData();
  updateCoinDisplays();

  return playerData.coins;
}

function spendCoins(amount) {
  amount = Math.max(0, Math.floor(Number(amount) || 0));

  if (playerData.coins < amount) {
    showMessage("NOT ENOUGH COINS!");
    return false;
  }

  playerData.coins -= amount;

  savePlayerData();
  updateCoinDisplays();

  return true;
}

/* ---------- SCREEN NAVIGATION ---------- */

function showScreen(screenName) {
  Object.values(screens).forEach(screen => {
    if (screen) screen.classList.remove("active");
  });

  const target = screens[screenName];

  if (target) {
    target.classList.add("active");
  }
}

function showHome() {
  gameRunning = false;
  gamePaused = false;
  gameOver = false;

  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }

  showScreen("home");

  updateCoinDisplays();
  refreshLevelButtons();
  updateCharacterStatus();
  updateMissionScreen();
}

function showMessage(message) {
  const popup = $("messagePopup");

  if (!popup) return;

  popup.textContent = message;
  popup.classList.add("show");

  clearTimeout(showMessage.timer);

  showMessage.timer = setTimeout(() => {
    popup.classList.remove("show");
  }, 2300);
}

/* ---------- DAILY MISSIONS ---------- */

const MISSION_LIMITS = {
  play: 1,
  collect: 20,
  level: 1,
  boss: 1
};

const MISSION_REWARD = 100;
const MISSION_DURATION = 24 * 60 * 60 * 1000;

function createMissionData() {
  return {
    resetAt: Date.now() + MISSION_DURATION,
    progress: {
      play: 0,
      collect: 0,
      level: 0,
      boss: 0
    },
    claimed: {
      play: false,
      collect: false,
      level: false,
      boss: false
    }
  };
}

let missionData = loadData(
  "lostValleyDailyMissions",
  createMissionData()
);

function normalizeMissionData() {
  if (!missionData || typeof missionData !== "object") {
    missionData = createMissionData();
  }

  if (!missionData.progress) missionData.progress = {};
  if (!missionData.claimed) missionData.claimed = {};

  Object.keys(MISSION_LIMITS).forEach(name => {
    missionData.progress[name] = Math.max(
      0,
      Number(missionData.progress[name]) || 0
    );

    missionData.claimed[name] =
      missionData.claimed[name] === true;
  });

  if (!Number.isFinite(Number(missionData.resetAt))) {
    missionData.resetAt = Date.now() + MISSION_DURATION;
  }
}

normalizeMissionData();

function saveMissionData() {
  saveData("lostValleyDailyMissions", missionData);
}

function resetDailyMissionsIfNeeded() {
  if (Date.now() >= missionData.resetAt) {
    missionData = createMissionData();
    saveMissionData();
  }
}

function updateMissionProgress(name, amount = 1) {
  if (!(name in MISSION_LIMITS)) return;

  resetDailyMissionsIfNeeded();

  if (missionData.progress[name] >= MISSION_LIMITS[name]) {
    return;
  }

  missionData.progress[name] = Math.min(
    MISSION_LIMITS[name],
    missionData.progress[name] + amount
  );

  saveMissionData();
  updateMissionScreen();
}

function updateMissionScreen() {
  resetDailyMissionsIfNeeded();

  Object.keys(MISSION_LIMITS).forEach(name => {
    const limit = MISSION_LIMITS[name];
    const progress = missionData.progress[name];
    const percent = Math.min(100, (progress / limit) * 100);

    const count = $("mission-count-" + name);
    const bar = $("progress-" + name);

    if (count) {
      count.textContent = `${progress} / ${limit}`;
    }

    if (bar) {
      bar.style.width = percent + "%";
    }
  });

  refreshMissionButtons();
  updateMissionTimer();
  updateCoinDisplays();
}

/* ---------- REWARDED AD CONNECTION ---------- */

function requestRewardedAd(onReward) {
  if (
    !window.LV_ADS ||
    typeof window.LV_ADS.showRewardedAd !== "function"
  ) {
    showMessage("REWARDED ADS NOT CONNECTED YET!");
    return;
  }

  let completed = false;

  window.LV_ADS.showRewardedAd({
    onReward: () => {
      if (completed) return;
      completed = true;
      onReward();
    },

    onClose: () => {
      if (!completed) {
        showMessage("AD CLOSED — NO REWARD");
      }
    },

    onError: () => {
      showMessage("AD NOT AVAILABLE");
    }
  });
}

/* ---------- CLAIM MISSION ---------- */

function claimMission(name) {
  if (!(name in MISSION_LIMITS)) return;

  resetDailyMissionsIfNeeded();

  const completed =
    missionData.progress[name] >= MISSION_LIMITS[name];

  if (!completed) {
    showMessage("COMPLETE THE MISSION FIRST!");
    return;
  }

  if (missionData.claimed[name]) {
    showMessage("REWARD ALREADY CLAIMED!");
    return;
  }

  requestRewardedAd(() => {
    missionData.claimed[name] = true;

    saveMissionData();
    addCoins(MISSION_REWARD);

    updateMissionScreen();
    showMessage("100 COINS REWARDED!");
  });
}

/* ---------- MISSION COUNTDOWN ---------- */

function updateMissionTimer() {
  const timer = $("missionResetTimer");

  if (!timer) return;

  let remaining = Math.max(
    0,
    missionData.resetAt - Date.now()
  );

  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);

  timer.textContent =
    `RESET IN ${String(hours).padStart(2, "0")}:` +
    `${String(minutes).padStart(2, "0")}:` +
    `${String(seconds).padStart(2, "0")}`;
}

/* ---------- MISSION BUTTON STATUS ---------- */

function refreshMissionButtons() {
  document.querySelectorAll("[data-mission-claim]").forEach(button => {
    const name = button.dataset.missionClaim;

    if (!(name in MISSION_LIMITS)) return;

    const complete =
      missionData.progress[name] >= MISSION_LIMITS[name];

    const claimed = missionData.claimed[name];

    button.disabled = !complete || claimed;

    if (claimed) {
      button.textContent = "REWARD CLAIMED";
    } else if (complete) {
      button.textContent = "WATCH AD TO CLAIM 100 COINS";
    } else {
      button.textContent = "MISSION IN PROGRESS";
    }
  });
}

/* =========================================
   LOST VALLEY — THE ADVENTURE
   GAME.JS — PART 2/5
========================================= */

/* ---------- CANVAS RESIZE ---------- */

function resizeCanvas() {
  if (!canvas || !ctx) return;

  const rect = canvas.getBoundingClientRect();

  if (!rect.width || !rect.height) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvasWidth = rect.width;
  canvasHeight = rect.height;

  canvas.width = Math.round(canvasWidth * dpr);
  canvas.height = Math.round(canvasHeight * dpr);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

/* ---------- LEVEL THEMES ---------- */

const LEVEL_THEMES = {
  1: {
    skyTop: "#75B9A0",
    skyBottom: "#D9EAC4",
    mountain: "#477D65",
    ground: "#356344",
    platform: "#8B7049"
  },

  2: {
    skyTop: "#A58B69",
    skyBottom: "#E6C99B",
    mountain: "#735A45",
    ground: "#67513B",
    platform: "#B18B5D"
  },

  3: {
    skyTop: "#769FB9",
    skyBottom: "#D9EDF2",
    mountain: "#547A91",
    ground: "#597F8D",
    platform: "#C4DCE2"
  },

  4: {
    skyTop: "#253C39",
    skyBottom: "#62776B",
    mountain: "#263F32",
    ground: "#263D2C",
    platform: "#68765B"
  },

  5: {
    skyTop: "#D69C55",
    skyBottom: "#F4D29A",
    mountain: "#A76C39",
    ground: "#9A6030",
    platform: "#C18B4C"
  },

  6: {
    skyTop: "#6B3430",
    skyBottom: "#D77B43",
    mountain: "#59312C",
    ground: "#4A2926",
    platform: "#9C5538"
  },

  7: {
    skyTop: "#171C2E",
    skyBottom: "#59445D",
    mountain: "#29283E",
    ground: "#252437",
    platform: "#77708A"
  }
};

/* ---------- CREATE PLAYER ---------- */

function createPlayer() {
  return {
    x: 75,
    y: canvasHeight - 150,

    width: PLAYER_WIDTH,
    height: PLAYER_HEIGHT,

    vx: 0,
    vy: 0,

    speed: PLAYER_SPEED,

    grounded: false,

    jumps: 0,
    maxJumps: 3,

    facing: 1,

    invincible: 0,

    animation: 0
  };
}

/* ---------- CREATE WORLD ---------- */

function createWorld() {
  platforms = [];
  gameCoins = [];
  enemies = [];
  boss = null;

  const groundY = canvasHeight - 85;

  /* MAIN GROUND */

  platforms.push({
    x: 0,
    y: groundY,
    width: WORLD_LENGTH,
    height: 200,
    type: "ground"
  });

  /* FLOATING PLATFORMS */

  const platformPositions = [
    [420, groundY - 95, 150],
    [760, groundY - 145, 160],
    [1100, groundY - 100, 170],
    [1480, groundY - 175, 155],
    [1850, groundY - 110, 180],
    [2210, groundY - 160, 160],
    [2580, groundY - 105, 180],
    [2950, groundY - 180, 170],
    [3320, groundY - 115, 190]
  ];

  platformPositions.forEach(position => {
    platforms.push({
      x: position[0],
      y: position[1],
      width: position[2],
      height: 22,
      type: "floating"
    });
  });

  /* COINS — 20 PER LEVEL */

  for (let i = 0; i < 20; i++) {
    const x = 220 + i * 185;

    const platform = platforms.find(p =>
      p.type === "floating" &&
      x >= p.x &&
      x <= p.x + p.width
    );

    gameCoins.push({
      x,
      y: platform
        ? platform.y - 35
        : groundY - 45,
      radius: 11,
      collected: false,
      rotation: 0
    });
  }

  /* ENEMIES */

  const enemyPositions = [
    650,
    1250,
    1950,
    2700,
    3300
  ];

  enemyPositions.forEach((x, index) => {
    enemies.push({
      x,
      y: groundY - 34,

      width: 34,
      height: 34,

      startX: x - 90,
      endX: x + 90,

      speed: 1.1,
      direction: index % 2 === 0 ? 1 : -1,

      alive: true
    });
  });

  /* BOSS */

  if (BOSS_LEVELS.includes(currentLevel)) {
    boss = {
      x: 3650,
      y: groundY - 82,

      width: 75,
      height: 82,

      maxHealth: 3,
      health: 3,

      speed: 1.3,
      direction: -1,

      alive: true,
      hitCooldown: 0
    };
  }
}

/* ---------- START LEVEL ---------- */

function startLevel(level) {
  currentLevel = Math.max(
    1,
    Math.min(TOTAL_LEVELS, Number(level) || 1)
  );

  if (currentLevel > playerData.unlockedLevel) {
    showMessage("LEVEL LOCKED!");
    return;
  }

  gameRunning = false;
  gamePaused = false;
  gameOver = false;

  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }

  hearts = STARTING_HEARTS;

  totalCoinsCollected = 0;
  levelCoinsCollected = 0;

  cameraX = 0;
  sessionMissionRecorded = false;

  showScreen("game");

  resizeCanvas();

  player = createPlayer();

  createWorld();

  updateGameInformation();

  gameRunning = true;
  lastTime = 0;

  animationFrame = requestAnimationFrame(gameLoop);
}

/* ---------- GAME INFORMATION ---------- */

function updateGameInformation() {
  const levelElement = $("currentLevel");
  const coinElement = $("gameCoins");
  const heartElement = $("gameHearts");

  if (levelElement) {
    levelElement.textContent = currentLevel;
  }

  if (coinElement) {
    coinElement.textContent = levelCoinsCollected;
  }

  if (heartElement) {
    heartElement.textContent =
      "❤️ ".repeat(hearts);
  }

  updateCoinDisplays();
}

/* ---------- PLAYER MOVEMENT ---------- */

function updatePlayer(delta) {
  if (!player) return;

  const step = Math.min(delta / 16.67, 2);

  player.vx = 0;

  if (keys.left) {
    player.vx = -player.speed;
    player.facing = -1;
  }

  if (keys.right) {
    player.vx = player.speed;
    player.facing = 1;
  }

  player.x += player.vx * step;

  player.x = Math.max(
    0,
    Math.min(WORLD_LENGTH - player.width, player.x)
  );

  player.vy += GRAVITY * step;
  player.y += player.vy * step;

  player.grounded = false;

  /* PLATFORM COLLISION */

  platforms.forEach(platform => {
    const horizontalOverlap =
      player.x + player.width > platform.x &&
      player.x < platform.x + platform.width;

    const previousBottom =
      player.y + player.height - player.vy * step;

    const currentBottom =
      player.y + player.height;

    if (
      horizontalOverlap &&
      player.vy >= 0 &&
      previousBottom <= platform.y + 5 &&
      currentBottom >= platform.y &&
      player.y < platform.y
    ) {
      player.y = platform.y - player.height;
      player.vy = 0;

      player.grounded = true;
      player.jumps = 0;
    }
  });

  /* FALL PROTECTION */

  if (player.y > canvasHeight + 100) {
    damagePlayer();
  }

  /* INVINCIBILITY TIMER */

  if (player.invincible > 0) {
    player.invincible -= delta;
  }

  player.animation += Math.abs(player.vx) * 0.05;

  /* CAMERA FOLLOW */

  const targetCamera =
    player.x - canvasWidth * 0.35;

  cameraX = Math.max(
    0,
    Math.min(
      WORLD_LENGTH - canvasWidth,
      targetCamera
    )
  );
}

/* ---------- PLAYER JUMP ---------- */

function jumpPlayer() {
  if (!gameRunning || gamePaused || gameOver || !player) {
    return;
  }

  if (player.jumps < player.maxJumps) {
    player.vy = JUMP_POWER;

    player.grounded = false;
    player.jumps++;

    jumpPressed = true;
  }
}

/* ---------- COIN COLLECTION ---------- */

function updateGameCoins() {
  if (!player) return;

  gameCoins.forEach(coin => {
    if (coin.collected) return;

    coin.rotation += 0.06;

    const dx =
      player.x + player.width / 2 - coin.x;

    const dy =
      player.y + player.height / 2 - coin.y;

    const distance = Math.sqrt(dx * dx + dy * dy);

    if (distance < coin.radius + 24) {
      coin.collected = true;

      totalCoinsCollected++;
      levelCoinsCollected++;

      addCoins(1);

      updateMissionProgress("collect", 1);

      updateGameInformation();
    }
  });
}

/* ---------- ENEMY MOVEMENT ---------- */

function updateEnemies(delta) {
  const step = Math.min(delta / 16.67, 2);

  enemies.forEach(enemy => {
    if (!enemy.alive) return;

    enemy.x += enemy.speed *
      enemy.direction * step;

    if (enemy.x <= enemy.startX) {
      enemy.direction = 1;
    }

    if (enemy.x >= enemy.endX) {
      enemy.direction = -1;
    }
  });
}

/* ---------- RECTANGLE COLLISION ---------- */

function rectanglesOverlap(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

/* =========================================
   LOST VALLEY — THE ADVENTURE
   GAME.JS — PART 3/5
========================================= */

/* ---------- PLAYER DAMAGE ---------- */

function damagePlayer() {
  if (!player || player.invincible > 0 || gameOver) {
    return;
  }

  hearts--;

  player.invincible = 1300;
  player.vy = -7;

  updateGameInformation();

  if (hearts <= 0) {
    loseGame();
  }
}

/* ---------- ENEMY COLLISION ---------- */

function checkEnemyCollisions() {
  if (!player) return;

  enemies.forEach(enemy => {
    if (!enemy.alive) return;

    if (rectanglesOverlap(player, enemy)) {
      const playerBottom = player.y + player.height;

      if (
        player.vy > 0 &&
        playerBottom - enemy.y < 22
      ) {
        enemy.alive = false;

        player.vy = JUMP_POWER * 0.65;
        player.jumps = 1;
      } else {
        damagePlayer();
      }
    }
  });
}

/* ---------- BOSS UPDATE ---------- */

function updateBoss(delta) {
  if (!boss || !boss.alive || !player) return;

  const step = Math.min(delta / 16.67, 2);

  boss.x += boss.speed * boss.direction * step;

  if (boss.x < 3450) {
    boss.direction = 1;
  }

  if (boss.x > 3850) {
    boss.direction = -1;
  }

  if (boss.hitCooldown > 0) {
    boss.hitCooldown -= delta;
  }

  if (!rectanglesOverlap(player, boss)) return;

  const playerBottom = player.y + player.height;

  if (
    player.vy > 0 &&
    playerBottom - boss.y < 28 &&
    boss.hitCooldown <= 0
  ) {
    boss.health--;
    boss.hitCooldown = 800;

    player.vy = JUMP_POWER * 0.7;
    player.jumps = 1;

    if (boss.health <= 0) {
      defeatBoss();
    }
  } else if (boss.hitCooldown <= 0) {
    damagePlayer();
  }
}

/* ---------- DEFEAT BOSS ---------- */

function defeatBoss() {
  if (!boss || !boss.alive) return;

  boss.alive = false;

  updateMissionProgress("boss", 1);

  showMessage("BOSS DEFEATED!");
}

/* ---------- DRAW BACKGROUND ---------- */

function drawBackground() {
  const theme = LEVEL_THEMES[currentLevel];

  const gradient = ctx.createLinearGradient(
    0, 0, 0, canvasHeight
  );

  gradient.addColorStop(0, theme.skyTop);
  gradient.addColorStop(1, theme.skyBottom);

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  /* SUN / MOON */

  ctx.beginPath();
  ctx.arc(
    canvasWidth * 0.82,
    canvasHeight * 0.18,
    32,
    0,
    Math.PI * 2
  );

  ctx.fillStyle =
    currentLevel === 7 ? "#E3D5A2" : "#FFF0B5";

  ctx.fill();

  /* DISTANT MOUNTAINS */

  ctx.fillStyle = theme.mountain;

  for (let i = 0; i < 8; i++) {
    const x =
      ((i * 230 - cameraX * 0.25) %
      (canvasWidth + 250)) - 100;

    const height = 100 + (i % 3) * 35;

    ctx.beginPath();
    ctx.moveTo(x, canvasHeight - 85);
    ctx.lineTo(x + 110, canvasHeight - 85 - height);
    ctx.lineTo(x + 220, canvasHeight - 85);
    ctx.closePath();
    ctx.fill();
  }

  /* DECORATIVE TREES */

  if (currentLevel !== 5) {
    for (let i = 0; i < 12; i++) {
      const x =
        ((i * 180 - cameraX * 0.55) %
        (canvasWidth + 200)) - 70;

      const y = canvasHeight - 85;

      ctx.fillStyle = "#47392C";
      ctx.fillRect(x + 12, y - 65, 13, 65);

      ctx.fillStyle =
        currentLevel === 7 ? "#383747" : "#24543C";

      ctx.beginPath();
      ctx.arc(x + 18, y - 70, 29, 0, Math.PI * 2);
      ctx.fill();

      ctx.beginPath();
      ctx.arc(x + 18, y - 95, 22, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* LEVEL TITLE */

  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.font = "bold 15px Arial";
  ctx.textAlign = "center";

  ctx.fillText(
    LEVEL_NAMES[currentLevel - 1],
    canvasWidth / 2,
    32
  );

  ctx.textAlign = "left";
}

/* ---------- DRAW PLATFORMS ---------- */

function drawPlatforms() {
  const theme = LEVEL_THEMES[currentLevel];

  platforms.forEach(platform => {
    const screenX = platform.x - cameraX;

    if (
      screenX + platform.width < 0 ||
      screenX > canvasWidth
    ) return;

    if (platform.type === "ground") {
      ctx.fillStyle = theme.ground;
    } else {
      ctx.fillStyle = theme.platform;
    }

    ctx.fillRect(
      screenX,
      platform.y,
      platform.width,
      platform.height
    );

    /* PLATFORM TOP */

    ctx.fillStyle =
      platform.type === "ground"
        ? "#6F9A58"
        : "#D4B879";

    ctx.fillRect(
      screenX,
      platform.y,
      platform.width,
      6
    );
  });
}

/* ---------- DRAW COINS ---------- */

function drawCoins() {
  gameCoins.forEach(coin => {
    if (coin.collected) return;

    const x = coin.x - cameraX;

    if (x < -30 || x > canvasWidth + 30) return;

    ctx.save();

    ctx.translate(x, coin.y);
    ctx.scale(
      Math.max(0.25, Math.abs(Math.cos(coin.rotation))),
      1
    );

    ctx.beginPath();
    ctx.arc(0, 0, coin.radius, 0, Math.PI * 2);

    ctx.fillStyle = "#F5C84B";
    ctx.fill();

    ctx.strokeStyle = "#A97819";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = "#8B5C13";
    ctx.font = "bold 13px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("$", 0, 1);

    ctx.restore();
  });
}

/* ---------- DRAW ENEMIES ---------- */

function drawEnemies() {
  enemies.forEach(enemy => {
    if (!enemy.alive) return;

    const x = enemy.x - cameraX;

    if (x < -50 || x > canvasWidth + 50) return;

    ctx.fillStyle = "#4A2828";

    ctx.beginPath();
    ctx.roundRect(
      x,
      enemy.y,
      enemy.width,
      enemy.height,
      9
    );
    ctx.fill();

    /* EYES */

    ctx.fillStyle = "#F4D5A1";

    ctx.fillRect(x + 7, enemy.y + 10, 6, 6);
    ctx.fillRect(x + 21, enemy.y + 10, 6, 6);

    ctx.fillStyle = "#151515";

    ctx.fillRect(x + 9, enemy.y + 12, 3, 3);
    ctx.fillRect(x + 23, enemy.y + 12, 3, 3);
  });
}

/* ---------- DRAW BOSS ---------- */

function drawBoss() {
  if (!boss || !boss.alive) return;

  const x = boss.x - cameraX;

  if (x < -100 || x > canvasWidth + 100) return;

  ctx.save();

  ctx.fillStyle =
    currentLevel === 3 ? "#8AC8DA" :
    currentLevel === 4 ? "#453B58" :
    "#B94D38";

  ctx.beginPath();
  ctx.roundRect(
    x,
    boss.y,
    boss.width,
    boss.height,
    15
  );
  ctx.fill();

  /* BOSS EYES */

  ctx.fillStyle = "#F8D45B";

  ctx.fillRect(x + 13, boss.y + 22, 12, 9);
  ctx.fillRect(x + 50, boss.y + 22, 12, 9);

  /* HEALTH BAR */

  const barWidth = 80;

  ctx.fillStyle = "#333333";
  ctx.fillRect(x - 2, boss.y - 17, barWidth, 8);

  ctx.fillStyle = "#D94B43";
  ctx.fillRect(
    x - 2,
    boss.y - 17,
    barWidth * (boss.health / boss.maxHealth),
    8
  );

  ctx.restore();
}

/* ---------- DRAW PLAYER ---------- */

function drawPlayer() {
  if (!player) return;

  if (
    player.invincible > 0 &&
    Math.floor(player.invincible / 100) % 2 === 0
  ) {
    return;
  }

  const x = player.x - cameraX;
  const y = player.y;

  ctx.save();

  ctx.translate(x + player.width / 2, y);
  ctx.scale(player.facing, 1);

  /* BODY COLOR */

  const outfitColors = [
    "#B99A55",
    "#292D38",
    "#527C4D",
    "#D7B95E"
  ];

  const outfitIndex = playerData.selectedOutfit;

  const bodyColor =
    outfitIndex >= 0 && outfitIndex < outfitColors.length
      ? outfitColors[outfitIndex]
      : "#B99A55";

  /* LEGS */

  ctx.fillStyle = "#292B35";

  ctx.fillRect(-11, 39, 9, 19);
  ctx.fillRect(2, 39, 9, 19);

  /* BOOTS */

  ctx.fillStyle = "#39291F";

  ctx.fillRect(-13, 53, 12, 5);
  ctx.fillRect(1, 53, 12, 5);

  /* BODY */

  ctx.fillStyle = bodyColor;

  ctx.beginPath();
  ctx.roundRect(-13, 18, 26, 27, 6);
  ctx.fill();

  /* HEAD */

  ctx.fillStyle = "#D7A77F";

  ctx.beginPath();
  ctx.arc(0, 11, 11, 0, Math.PI * 2);
  ctx.fill();

  /* HAIR */

  ctx.fillStyle = "#33251F";

  ctx.beginPath();
  ctx.arc(0, 7, 11, Math.PI, Math.PI * 2);
  ctx.fill();

  /* EYE */

  ctx.fillStyle = "#211A16";
  ctx.fillRect(4, 10, 3, 3);

  /* SCARF */

  ctx.fillStyle = "#8F3E32";
  ctx.fillRect(-12, 19, 24, 5);

  ctx.restore();
}

/* ---------- FINISH LINE ---------- */

function drawFinishLine() {
  const x = WORLD_LENGTH - 100 - cameraX;

  if (x < -100 || x > canvasWidth + 100) return;

  const groundY = canvasHeight - 85;

  ctx.fillStyle = "#E9E4D8";
  ctx.fillRect(x, groundY - 125, 7, 125);

  ctx.fillStyle = "#C5A45B";

  ctx.beginPath();
  ctx.moveTo(x + 7, groundY - 125);
  ctx.lineTo(x + 67, groundY - 108);
  ctx.lineTo(x + 7, groundY - 90);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 11px Arial";
  ctx.fillText("FINISH", x - 4, groundY - 138);
}

/* ---------- DRAW GAME ---------- */

function drawGame() {
  if (!ctx || !canvasWidth || !canvasHeight) return;

  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  drawBackground();
  drawPlatforms();
  drawCoins();
  drawEnemies();
  drawBoss();
  drawFinishLine();
  drawPlayer();
}

/* =========================================
   LOST VALLEY — THE ADVENTURE
   GAME.JS — PART 4/5
========================================= */

/* ---------- GAME LOOP ---------- */

function gameLoop(timestamp) {
  if (!gameRunning || gamePaused || gameOver) return;

  if (!lastTime) lastTime = timestamp;

  const delta = Math.min(timestamp - lastTime, 40);
  lastTime = timestamp;

  updatePlayer(delta);
  updateGameCoins();
  updateEnemies(delta);
  checkEnemyCollisions();
  updateBoss(delta);

  drawGame();

  checkLevelFinish();

  if (gameRunning && !gamePaused && !gameOver) {
    animationFrame = requestAnimationFrame(gameLoop);
  }
}

/* ---------- LEVEL FINISH CHECK ---------- */

function checkLevelFinish() {
  if (!player || gameOver) return;

  if (player.x + player.width >= WORLD_LENGTH - 100) {
    if (boss && boss.alive) {
      showMessage("DEFEAT THE BOSS FIRST!");
      player.x = WORLD_LENGTH - 180;
      return;
    }

    completeLevel();
  }
}

/* ---------- COMPLETE LEVEL ---------- */

function completeLevel() {
  if (gameOver) return;

  gameOver = true;
  gameRunning = false;

  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }

  updateMissionProgress("level", 1);

  const bonusCoins = 25;
  addCoins(bonusCoins);

  // UNLOCK NEXT LEVEL
  if (currentLevel >= playerData.unlockedLevel) {
    playerData.unlockedLevel = Math.min(
      TOTAL_LEVELS,
      currentLevel + 1
    );
  }

  savePlayerData();

  // WIN SCREEN DETAILS
  const winMessage = $("winMessage");
  const winLevel = $("winLevel");
  const winCoins = $("winCoins");
  const nextButton = $("nextLevelBtn");

  if (winMessage) {
    winMessage.textContent =
      currentLevel === TOTAL_LEVELS
        ? "AMAZING! YOU COMPLETED THE ENTIRE ADVENTURE!"
        : "Excellent! You conquered this level!";
  }

  if (winLevel) {
    winLevel.textContent = currentLevel;
  }

  if (winCoins) {
    winCoins.textContent =
      levelCoinsCollected + bonusCoins;
  }

  // FINAL LEVEL BUTTON
  if (nextButton) {
    nextButton.textContent =
      currentLevel === TOTAL_LEVELS
        ? "ADVENTURE COMPLETED!"
        : "NEXT LEVEL";

    nextButton.disabled =
      currentLevel === TOTAL_LEVELS;
  }

  showScreen("win");

  refreshLevelButtons();
  updateCoinDisplays();
}
/* ---------- LOSE GAME ---------- */

function loseGame() {
  if (gameOver) return;

  gameOver = true;
  gameRunning = false;

  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }

  if (!sessionMissionRecorded) {
    updateMissionProgress("play", 1);
    sessionMissionRecorded = true;
  }

  const title = $("lossTitle");
  const details = $("lossDetails");

  if (title) {
    title.textContent = "ADVENTURE FAILED";
  }

  if (details) {
    details.textContent =
      `You collected ${levelCoinsCollected} coins.`;
  }

  showScreen("loss");
}

/* ---------- PAUSE GAME ---------- */

function pauseGame() {
  if (!gameRunning || gameOver) return;

  gamePaused = true;
  gameRunning = false;

  if (animationFrame) {
    cancelAnimationFrame(animationFrame);
    animationFrame = null;
  }

  showScreen("pause");
}

/* ---------- RESUME GAME ---------- */

function resumeGame() {
  if (gameOver || !player) return;

  showScreen("game");

  resizeCanvas();

  gamePaused = false;
  gameRunning = true;

  lastTime = 0;

  animationFrame = requestAnimationFrame(gameLoop);
}

/* ---------- RESTART LEVEL ---------- */

function restartLevel() {
  startLevel(currentLevel);
}

/* ---------- LEVEL BUTTONS ---------- */

function refreshLevelButtons() {
  document.querySelectorAll(".level-btn").forEach(button => {
    const level = Number(button.dataset.level);

    if (!level) return;

    const unlocked = level <= playerData.unlockedLevel;

    button.disabled = !unlocked;
    button.classList.toggle("locked", !unlocked);
    button.classList.toggle("unlocked", unlocked);

    const status = button.querySelector(".level-status");

    if (status) {
      status.textContent = unlocked ? "UNLOCKED" : "LOCKED";
    }
  });
}

/* ---------- CHARACTER STATUS ---------- */

const CHARACTER_PRICES = {
  0: 0,
  1: 0
};

function updateCharacterStatus() {
  document.querySelectorAll(".select-character-btn").forEach(button => {
    const id = Number(button.dataset.character);

    if (!Number.isInteger(id)) return;

    const unlocked =
      playerData.unlockedCharacters.includes(id);

    const selected =
      playerData.selectedCharacter === id;

    button.disabled = !unlocked;

    button.textContent = selected
      ? "SELECTED"
      : unlocked
        ? "SELECT"
        : "LOCKED";
  });

  updateCoinDisplays();
}

/* ---------- SELECT CHARACTER ---------- */

function selectCharacter(id) {
  id = Number(id);

  if (!playerData.unlockedCharacters.includes(id)) {
    showMessage("CHARACTER LOCKED!");
    return;
  }

  playerData.selectedCharacter = id;

  savePlayerData();
  updateCharacterStatus();

  showMessage("CHARACTER SELECTED!");
}

/* ---------- OUTFIT STATUS ---------- */

function updateOutfitStatus() {
  document.querySelectorAll(".outfit-ad-btn").forEach(button => {
    const id = Number(button.dataset.outfit);

    if (!Number.isInteger(id)) return;

    const unlocked =
      playerData.unlockedOutfits.includes(id);

    button.disabled = unlocked;

    button.textContent = unlocked
      ? "UNLOCKED"
      : "WATCH AD TO UNLOCK";
  });
}

/* ---------- OUTFIT AD ---------- */

function unlockOutfit(id) {
  id = Number(id);

  if (!Number.isInteger(id) || id < 0 || id > 3) return;

  if (playerData.unlockedOutfits.includes(id)) {
    showMessage("OUTFIT ALREADY UNLOCKED!");
    return;
  }

  requestRewardedAd(() => {
    playerData.unlockedOutfits.push(id);
    playerData.selectedOutfit = id;

    savePlayerData();
    updateOutfitStatus();

    showMessage("OUTFIT UNLOCKED!");
  });
}

/* ---------- CHARACTER AD ---------- */

function unlockCharacter(id) {
  id = Number(id);

  if (id !== 1) return;

  if (playerData.unlockedCharacters.includes(id)) {
    showMessage("CHARACTER ALREADY UNLOCKED!");
    return;
  }

  requestRewardedAd(() => {
    playerData.unlockedCharacters.push(id);
    playerData.selectedCharacter = id;

    savePlayerData();
    updateCharacterStatus();

    showMessage("CHARACTER UNLOCKED!");
  });
}

/* ---------- SKILL SHOP ---------- */

const SKILL_PRICES = {
  triple: 5000,
  shield: 15000
};

function updateSkillStatus() {
  document.querySelectorAll(".skill-buy-btn").forEach(button => {
    const skill = button.dataset.skill;

    if (!(skill in SKILL_PRICES)) return;

    const unlocked =
      playerData.unlockedSkills.includes(skill);

    button.disabled = unlocked;

    button.textContent = unlocked
      ? "OWNED"
      : `BUY — ${SKILL_PRICES[skill]} COINS`;
  });
}

/* ---------- BUY SKILL ---------- */

function buySkill(skill) {
  if (!(skill in SKILL_PRICES)) return;

  if (playerData.unlockedSkills.includes(skill)) {
    showMessage("SKILL ALREADY OWNED!");
    return;
  }

  const price = SKILL_PRICES[skill];

  if (!spendCoins(price)) return;

  playerData.unlockedSkills.push(skill);

  savePlayerData();
  updateSkillStatus();

  showMessage("SKILL UNLOCKED!");
}

/* ---------- COIN DEAL STATUS ---------- */

function updateCoinDealStatus() {
  document.querySelectorAll(".coin-deal-btn").forEach(button => {
    const ads = Number(button.dataset.ads);

    if (!Number.isFinite(ads) || ads < 1) {
      button.disabled = true;
      return;
    }

    button.disabled = false;
  });
}

/* ---------- CLAIM COIN DEAL ---------- */

function claimCoinDeal(coins, ads) {
  coins = Number(coins);
  ads = Number(ads);

  if (
    !Number.isFinite(coins) ||
    !Number.isFinite(ads) ||
    coins <= 0 ||
    ads <= 0
  ) return;

  let completedAds = 0;

  function watchNextAd() {
    if (completedAds >= ads) {
      addCoins(coins);
      showMessage(`${coins.toLocaleString()} COINS ADDED!`);
      return;
    }

    requestRewardedAd(() => {
      completedAds++;

      if (completedAds < ads) {
        watchNextAd();
      } else {
        addCoins(coins);
        showMessage(`${coins.toLocaleString()} COINS ADDED!`);
      }
    });
  }

  watchNextAd();
}

/* ---------- REFRESH ALL SHOP DATA ---------- */

function refreshShop() {
  updateCharacterStatus();
  updateOutfitStatus();
  updateSkillStatus();
  updateCoinDealStatus();
  updateCoinDisplays();
}

/* ---------- REFRESH ALL DISPLAYS ---------- */

function refreshAllDisplays() {
  updateCoinDisplays();
  refreshLevelButtons();
  refreshShop();
  updateMissionScreen();
}

/* =========================================
   LOST VALLEY — THE ADVENTURE
   GAME.JS — PART 5/5
   FINAL CONNECTIONS
========================================= */

/* ---------- COMPLETE LEVEL MISSION FIX ---------- */

const originalCompleteLevel = completeLevel;

completeLevel = function () {
  if (!sessionMissionRecorded) {
    updateMissionProgress("play", 1);
    sessionMissionRecorded = true;
  }

  originalCompleteLevel();
};

/* ---------- BUTTON HELPER ---------- */

function onClick(id, callback) {
  const element = $(id);

  if (!element) return;

  element.addEventListener("click", event => {
    event.preventDefault();
    callback();
  });
}

/* ---------- MAIN NAVIGATION ---------- */

onClick("enterGameBtn", () => {
  showHome();
});

onClick("playBtn", () => {
  showScreen("levels");
  refreshLevelButtons();
});

onClick("charactersBtn", () => {
  showScreen("characters");
  updateCharacterStatus();
  updateOutfitStatus();
});

onClick("shopBtn", () => {
  showScreen("shop");
  refreshShop();
});

onClick("coinsBtn", () => {
  showScreen("coins");
  updateCoinDisplays();
});

onClick("missionsBtn", () => {
  showScreen("missions");
  updateMissionScreen();
});

/* ---------- LEVEL SELECTION ---------- */

document.querySelectorAll(".level-btn").forEach(button => {
  button.addEventListener("click", () => {
    const level = Number(button.dataset.level);

    if (
      Number.isInteger(level) &&
      level >= 1 &&
      level <= TOTAL_LEVELS
    ) {
      startLevel(level);
    }
  });
});

/* ---------- BACK BUTTONS ---------- */

document.querySelectorAll(".backBtn").forEach(button => {
  button.addEventListener("click", event => {
    event.preventDefault();

    showHome();
  });
});

/* ---------- PAUSE CONTROLS ---------- */

onClick("pauseBtn", pauseGame);
onClick("resumeBtn", resumeGame);
onClick("restartBtn", restartLevel);

onClick("pauseHomeBtn", () => {
  showHome();
});

/* ---------- WIN / LOSS CONTROLS ---------- */

onClick("retryBtn", restartLevel);

onClick("lossHomeBtn", () => {
  showHome();
});

onClick("winHomeBtn", () => {
  showHome();
});
/* ---------- WIN SCREEN RESTART ---------- */

onClick("winRestartBtn", restartLevel);

onClick("nextLevelBtn", () => {
  if (currentLevel < TOTAL_LEVELS) {
    startLevel(currentLevel + 1);
  } else {
    showHome();
    showMessage("YOU COMPLETED LOST VALLEY!");
  }
});

/* ---------- CHARACTER SELECTION ---------- */

document.querySelectorAll(
  ".select-character-btn"
).forEach(button => {
  button.addEventListener("click", () => {
    selectCharacter(button.dataset.character);
  });
});

/* ---------- CHARACTER AD BUTTONS ---------- */

document.querySelectorAll(
  ".ad-unlock-btn"
).forEach(button => {
  button.addEventListener("click", () => {
    unlockCharacter(button.dataset.character);
  });
});

/* ---------- OUTFIT AD BUTTONS ---------- */

document.querySelectorAll(
  ".outfit-ad-btn"
).forEach(button => {
  button.addEventListener("click", () => {
    unlockOutfit(button.dataset.outfit);
  });
});

/* ---------- SKILL BUY BUTTONS ---------- */

document.querySelectorAll(
  ".skill-buy-btn"
).forEach(button => {
  button.addEventListener("click", () => {
    buySkill(button.dataset.skill);
  });
});

/* ---------- COIN DEAL BUTTONS ---------- */

document.querySelectorAll(
  ".coin-deal-btn"
).forEach(button => {
  button.addEventListener("click", () => {
    claimCoinDeal(
      button.dataset.coins,
      button.dataset.ads
    );
  });
});

/* ---------- DAILY MISSION BUTTONS ---------- */

document.querySelectorAll(
  ".mission-claim-btn, [data-mission-claim]"
).forEach(button => {
  button.addEventListener("click", () => {
    claimMission(button.dataset.missionClaim);
  });
});

/* ---------- MOBILE MOVEMENT CONTROLS ---------- */

function setupHoldButton(id, direction) {
  const button = $(id);

  if (!button) return;

  const start = event => {
    event.preventDefault();

    if (direction === "left") {
      keys.left = true;
    }

    if (direction === "right") {
      keys.right = true;
    }
  };

  const stop = event => {
    if (event) event.preventDefault();

    if (direction === "left") {
      keys.left = false;
    }

    if (direction === "right") {
      keys.right = false;
    }
  };

  button.addEventListener("pointerdown", start);
  button.addEventListener("pointerup", stop);
  button.addEventListener("pointercancel", stop);
  button.addEventListener("pointerleave", stop);
  button.addEventListener("contextmenu", event => {
    event.preventDefault();
  });
}

setupHoldButton("leftBtn", "left");
setupHoldButton("rightBtn", "right");

/* ---------- MOBILE JUMP BUTTON ---------- */

const jumpButton = $("jumpBtn");

if (jumpButton) {
  jumpButton.addEventListener("pointerdown", event => {
    event.preventDefault();
    jumpPlayer();
  });

  jumpButton.addEventListener("contextmenu", event => {
    event.preventDefault();
  });
}

/* ---------- KEYBOARD CONTROLS ---------- */

document.addEventListener("keydown", event => {
  if (
    ["ArrowLeft", "ArrowRight", "ArrowUp", "Space"].includes(event.code)
  ) {
    event.preventDefault();
  }

  if (event.code === "ArrowLeft" || event.code === "KeyA") {
    keys.left = true;
  }

  if (event.code === "ArrowRight" || event.code === "KeyD") {
    keys.right = true;
  }

  if (
    event.code === "Space" ||
    event.code === "ArrowUp" ||
    event.code === "KeyW"
  ) {
    if (!event.repeat) {
      jumpPlayer();
    }
  }

  if (event.code === "Escape" && gameRunning) {
    pauseGame();
  }
});

document.addEventListener("keyup", event => {
  if (event.code === "ArrowLeft" || event.code === "KeyA") {
    keys.left = false;
  }

  if (event.code === "ArrowRight" || event.code === "KeyD") {
    keys.right = false;
  }
});

/* ---------- STOP MOVEMENT WHEN APP HIDDEN ---------- */

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    keys.left = false;
    keys.right = false;

    if (gameRunning) {
      pauseGame();
    }
  }
});

/* ---------- WINDOW RESIZE ---------- */

window.addEventListener("resize", () => {
  if (screens.game && screens.game.classList.contains("active")) {
    resizeCanvas();
    drawGame();
  }
});

/* ---------- INITIALIZE GAME ---------- */

function initializeGame() {
  showScreen("entry");

  resetDailyMissionsIfNeeded();

  updateCoinDisplays();
  refreshAllDisplays();

  updateMissionTimer();

  setInterval(() => {
    resetDailyMissionsIfNeeded();
    updateMissionTimer();
  }, 1000);

  console.log("LOST VALLEY INITIALIZED");
}

/* ---------- START ---------- */

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded",
    initializeGame
  );
} else {
  initializeGame();
}

/* ---------- SKIP LEVEL WITH REWARDED AD ---------- */

function skipLevelWithAd() {
  if (!gameOver) return;

  if (currentLevel >= TOTAL_LEVELS) {
    showMessage("THIS IS THE FINAL LEVEL!");
    return;
  }

  const nextLevel = currentLevel + 1;

  requestRewardedAd(() => {
    playerData.unlockedLevel = Math.max(
      playerData.unlockedLevel,
      nextLevel
    );

    savePlayerData();
    refreshLevelButtons();

    showMessage("LEVEL SKIPPED!");

    startLevel(nextLevel);
  });
}

onClick("skipLevelAdBtn", skipLevelWithAd);
