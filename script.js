const screens = {
  hub: document.querySelector("#hubScreen"),
  clicker: document.querySelector("#clickerScreen"),
  sheep: document.querySelector("#sheepScreen"),
  survival: document.querySelector("#survivalScreen")
};

const keys = new Set();
let activeGame = "hub";
let cleanupActiveGame = () => {};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const rand = (min, max) => Math.random() * (max - min) + min;
const isSpaceKey = event => event.code === "Space" || event.key === " " || event.key === "Spacebar";
const overlap = (a, b) => (
  a.x < b.x + b.w &&
  a.x + a.w > b.x &&
  a.y < b.y + b.h &&
  a.y + a.h > b.y
);

function showScreen(name) {
  cleanupActiveGame();
  cleanupActiveGame = () => {};
  activeGame = name;
  Object.values(screens).forEach(screen => screen.classList.remove("active"));
  screens[name].classList.add("active");
  document.querySelector("#restartButton").style.visibility = name === "hub" ? "hidden" : "visible";
  document.querySelector("#backButton").style.visibility = name === "hub" ? "hidden" : "visible";

  if (name === "clicker") cleanupActiveGame = startClicker();
  if (name === "sheep") cleanupActiveGame = startSheep();
  if (name === "survival") cleanupActiveGame = startSurvival();
}

document.querySelector("#homeButton").addEventListener("click", () => showScreen("hub"));
document.querySelector("#backButton").addEventListener("click", () => showScreen("hub"));
document.querySelector("#restartButton").addEventListener("click", () => showScreen(activeGame));
document.querySelectorAll("[data-game]").forEach(button => {
  button.addEventListener("click", () => showScreen(button.dataset.game));
});

window.addEventListener("keydown", event => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.code) || isSpaceKey(event)) {
    event.preventDefault();
  }
  keys.add(event.code);
});

window.addEventListener("keyup", event => keys.delete(event.code));

function startClicker() {
  const countEl = document.querySelector("#crumbCount");
  const rateEl = document.querySelector("#crumbRate");
  const statusEl = document.querySelector("#clickerStatus");
  const cookieButton = document.querySelector("#cookieButton");
  const shopList = document.querySelector("#shopList");
  let crumbs = 0;
  let clickPower = 1;
  let perSecond = 0;
  let milestoneReached = false;
  let last = performance.now();
  let shopSignature = "";

  const upgrades = [
    { name: "Butter Glove", detail: "+1 per click", base: 20, owned: 0, buy: () => { clickPower += 1; } },
    { name: "Helpful Toaster", detail: "+2 crumbs/sec", base: 55, owned: 0, buy: () => { perSecond += 2; } },
    { name: "Tiny Bakery", detail: "+9 crumbs/sec", base: 160, owned: 0, buy: () => { perSecond += 9; } }
  ];

  function price(upgrade) {
    return Math.floor(upgrade.base * Math.pow(1.65, upgrade.owned));
  }

  function addCrumbs(amount) {
    crumbs += amount;
    if (crumbs >= 500 && !milestoneReached) {
      milestoneReached = true;
      statusEl.textContent = "500 crumb milestone reached. The bakery keeps growing.";
      statusEl.className = "status-line win";
    }
    render();
  }

  function render() {
    countEl.textContent = Math.floor(crumbs);
    rateEl.textContent = `+${perSecond}/sec, +${clickPower}/click`;
    renderShop();
  }

  function renderShop() {
    const nextSignature = `${Math.floor(crumbs)}|${upgrades.map(upgrade => upgrade.owned).join(",")}`;
    if (nextSignature === shopSignature) return;
    shopSignature = nextSignature;
    shopList.innerHTML = "";
    upgrades.forEach(upgrade => {
      const cost = price(upgrade);
      const button = document.createElement("button");
      button.type = "button";
      button.disabled = crumbs < cost;
      button.innerHTML = `<span>${upgrade.name}</span><b>${cost} crumbs</b><small>${upgrade.detail} | Owned ${upgrade.owned}</small>`;
      button.addEventListener("click", () => {
        if (crumbs < cost) return;
        crumbs -= cost;
        upgrade.owned += 1;
        upgrade.buy();
        statusEl.textContent = `${upgrade.name} purchased.`;
        render();
      });
      shopList.append(button);
    });
  }

  function clickCookie() {
    addCrumbs(clickPower);
    if (!milestoneReached) statusEl.textContent = "Crunch. Keep going.";
  }

  function keyClick(event) {
    if (activeGame === "clicker" && isSpaceKey(event)) clickCookie();
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (perSecond > 0) addCrumbs(perSecond * dt);
    frame = requestAnimationFrame(tick);
  }

  let frame = requestAnimationFrame(tick);
  cookieButton.addEventListener("click", clickCookie);
  window.addEventListener("keydown", keyClick);
  statusEl.className = "status-line";
  statusEl.textContent = "Click to begin.";
  render();

  return () => {
    cancelAnimationFrame(frame);
    cookieButton.removeEventListener("click", clickCookie);
    window.removeEventListener("keydown", keyClick);
  };
}

function startSheep() {
  const arena = document.querySelector("#sheepArena");
  const player = document.querySelector("#sheepPlayer");
  const killsEl = document.querySelector("#sheepKills");
  const woolEl = document.querySelector("#sheepWool");
  const timeEl = document.querySelector("#sheepTime");
  const statusEl = document.querySelector("#sheepStatus");
  const sheepShop = document.querySelector("#sheepShop");
  const swingButton = document.querySelector("#swingButton");
  const killSplash = document.querySelector("#killSplash");
  arena.querySelectorAll(".target-sheep").forEach(node => node.remove());

  const state = {
    player: { x: 46, y: 46, w: 42, h: 62, speed: 245, range: 78, swingTimer: 0, cooldown: 0 },
    sheep: [],
    kills: 0,
    wool: 0,
    woolValue: 1,
    time: 0,
    splashTimer: 0,
    ended: false,
    last: performance.now()
  };

  const upgrades = [
    { name: "Fast Boots", detail: "+45 move speed", cost: 5, owned: 0, buy: () => { state.player.speed += 45; } },
    { name: "Long Axe", detail: "+22 swing range and a longer axe", cost: 8, owned: 0, buy: () => { state.player.range += 22; } },
    { name: "Wool Bag", detail: "+1 wool per sheep", cost: 12, owned: 0, buy: () => { state.woolValue += 1; } }
  ];
  let shopSignature = "";

  function bounds() {
    return { w: arena.clientWidth, h: arena.clientHeight };
  }

  function makeSheep() {
    const b = bounds();
    const node = document.createElement("div");
    node.className = "target-sheep";
    arena.append(node);
    return {
      node,
      x: rand(26, b.w - 98),
      y: rand(26, b.h - 76),
      w: 72,
      h: 50,
      vx: rand(-75, 75),
      vy: rand(-75, 75),
      turn: rand(0.4, 1.4)
    };
  }

  function spawnSheep() {
    while (state.sheep.length < 6) {
      state.sheep.push(makeSheep());
    }
  }

  function distanceToSheep(item) {
    const playerCenterX = state.player.x + state.player.w / 2;
    const playerCenterY = state.player.y + state.player.h / 2;
    const sheepCenterX = item.x + item.w / 2;
    const sheepCenterY = item.y + item.h / 2;
    return Math.hypot(playerCenterX - sheepCenterX, playerCenterY - sheepCenterY);
  }

  function showKillSplash() {
    state.splashTimer = 2.5;
    killSplash.classList.add("show");
  }

  function swing() {
    if (state.ended || state.player.cooldown > 0) return;
    state.player.swingTimer = 0.32;
    state.player.cooldown = 0.34;
    let closest = null;
    let closestDistance = Infinity;
    state.sheep.forEach(item => {
      const distance = distanceToSheep(item);
      if (distance < closestDistance) {
        closest = item;
        closestDistance = distance;
      }
    });

    if (!closest || closestDistance > state.player.range) {
      statusEl.textContent = "Too far away. Step closer before swinging.";
      render();
      return;
    }

    closest.node.remove();
    state.sheep = state.sheep.filter(item => item !== closest);
    state.kills += 1;
    state.wool += state.woolValue;
    statusEl.textContent = `Sheep down. +${state.woolValue} wool.`;
    showKillSplash();
    spawnSheep();
    render();
  }

  function movePlayer(dt) {
    let dx = 0;
    let dy = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;
    if (dx && dy) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    const b = bounds();
    state.player.x = clamp(state.player.x + dx * state.player.speed * dt, 0, b.w - state.player.w);
    state.player.y = clamp(state.player.y + dy * state.player.speed * dt, 0, b.h - state.player.h);
  }

  function moveSheep(dt) {
    const b = bounds();
    state.sheep.forEach(item => {
      item.turn -= dt;
      if (item.turn <= 0) {
        item.vx = rand(-90, 90);
        item.vy = rand(-90, 90);
        item.turn = rand(0.45, 1.35);
      }
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      if (item.x <= 0 || item.x + item.w >= b.w) item.vx *= -1;
      if (item.y <= 0 || item.y + item.h >= b.h) item.vy *= -1;
      item.x = clamp(item.x, 0, b.w - item.w);
      item.y = clamp(item.y, 0, b.h - item.h);
    });
  }

  function renderShop() {
    const nextSignature = `${state.wool}|${state.ended}|${upgrades.map(upgrade => upgrade.owned).join(",")}`;
    if (nextSignature === shopSignature) return;
    shopSignature = nextSignature;
    sheepShop.innerHTML = "";
    upgrades.forEach(upgrade => {
      const currentCost = upgrade.cost + upgrade.owned * Math.ceil(upgrade.cost * 0.75);
      const button = document.createElement("button");
      button.type = "button";
      button.disabled = state.ended || state.wool < currentCost;
      button.innerHTML = `<span>${upgrade.name}</span><b>${currentCost}</b><small>${upgrade.detail} | Owned ${upgrade.owned}</small>`;
      button.addEventListener("click", () => {
        if (state.ended || state.wool < currentCost) return;
        state.wool -= currentCost;
        upgrade.owned += 1;
        upgrade.buy();
        statusEl.textContent = `${upgrade.name} upgraded.`;
        render();
      });
      sheepShop.append(button);
    });
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - state.last) / 1000);
    state.last = now;
    state.splashTimer = Math.max(0, state.splashTimer - dt);
    if (state.splashTimer <= 0) killSplash.classList.remove("show");
    if (!state.ended) {
      state.time += dt;
      state.player.swingTimer = Math.max(0, state.player.swingTimer - dt);
      state.player.cooldown = Math.max(0, state.player.cooldown - dt);
      movePlayer(dt);
      moveSheep(dt);
      spawnSheep();
    }
    render();
    frame = requestAnimationFrame(tick);
  }

  function render() {
    player.style.transform = `translate(${state.player.x}px, ${state.player.y}px)`;
    const longAxe = upgrades.find(upgrade => upgrade.name === "Long Axe");
    player.style.setProperty("--axe-length", `${36 + longAxe.owned * 18}px`);
    player.classList.toggle("swinging", state.player.swingTimer > 0);
    state.sheep.forEach(item => {
      item.node.style.transform = `translate(${item.x}px, ${item.y}px)`;
    });
    killsEl.textContent = state.kills;
    woolEl.textContent = state.wool;
    timeEl.textContent = Math.floor(state.time);
    renderShop();
  }

  function keySwing(event) {
    if (activeGame === "sheep" && isSpaceKey(event)) swing();
  }

  spawnSheep();
  let frame = requestAnimationFrame(tick);
  swingButton.addEventListener("click", swing);
  window.addEventListener("keydown", keySwing);
  killSplash.classList.remove("show");
  statusEl.className = "status-line";
  statusEl.textContent = "Get close to a sheep and swing.";
  render();

  return () => {
    cancelAnimationFrame(frame);
    swingButton.removeEventListener("click", swing);
    window.removeEventListener("keydown", keySwing);
    killSplash.classList.remove("show");
  };
}

function startSurvival() {
  const arena = document.querySelector("#survivalArena");
  const survivor = document.querySelector("#survivor");
  const healthEl = document.querySelector("#survivalHealth");
  const timeEl = document.querySelector("#survivalTime");
  const eventEl = document.querySelector("#survivalEvent");
  const statusEl = document.querySelector("#survivalStatus");
  arena.querySelectorAll(".rain, .spark, .wind, .rock, .cart, .heart").forEach(node => node.remove());

  const state = {
    player: { x: 80, y: 80, w: 34, h: 56, speed: 260, invincible: 0 },
    objects: [],
    health: 5,
    time: 0,
    spawnTimer: 0,
    eventTimer: 0,
    event: "Calm",
    wind: 0,
    ended: false,
    last: performance.now()
  };

  function bounds() {
    return { w: arena.clientWidth, h: arena.clientHeight };
  }

  function addObject(kind) {
    const b = bounds();
    const node = document.createElement("div");
    node.className = kind;
    arena.append(node);
    if (kind === "rain") {
      state.objects.push({ kind, node, x: rand(0, b.w - 16), y: -40, w: 16, h: 32, vx: rand(-20, 20), vy: rand(170, 260) + state.time * 2 });
    } else if (kind === "spark") {
      state.objects.push({ kind, node, x: rand(0, b.w - 24), y: rand(0, b.h - 24), w: 24, h: 24, vx: rand(-120, 120), vy: rand(-120, 120), life: 4 });
    } else if (kind === "wind") {
      const fromLeft = Math.random() < 0.5;
      state.objects.push({ kind, node, x: fromLeft ? -80 : b.w + 10, y: rand(20, b.h - 40), w: 70, h: 18, vx: fromLeft ? 220 : -220, vy: 0, life: 3 });
    } else if (kind === "rock") {
      state.objects.push({ kind, node, x: rand(0, b.w - 34), y: -52, w: 34, h: 34, vx: rand(-35, 35), vy: rand(240, 350) + state.time * 1.5 });
    } else if (kind === "cart") {
      const fromLeft = Math.random() < 0.5;
      state.objects.push({ kind, node, x: fromLeft ? -100 : b.w + 18, y: rand(42, b.h - 54), w: 82, h: 38, vx: fromLeft ? rand(250, 360) : rand(-360, -250), vy: 0 });
    } else if (kind === "heart") {
      state.objects.push({ kind, node, x: rand(0, b.w - 26), y: -40, w: 26, h: 26, vx: rand(-15, 15), vy: 115 });
    }
  }

  function chooseEvent() {
    const events = ["Red Rain", "Side Wind", "Floor Sparks", "Rock Fall", "Cross Traffic", "First Aid"];
    state.event = events[Math.floor(Math.random() * events.length)];
    state.eventTimer = rand(3.2, 5.4);
    state.wind = state.event === "Side Wind" ? (Math.random() < 0.5 ? -95 : 95) : 0;
    statusEl.textContent = `${state.event}. Keep your feet awake.`;
  }

  function eventKind() {
    if (state.event === "Floor Sparks") return "spark";
    if (state.event === "Side Wind") return "wind";
    if (state.event === "Rock Fall") return "rock";
    if (state.event === "Cross Traffic") return "cart";
    if (state.event === "First Aid") return "heart";
    return "rain";
  }

  function hurt() {
    if (state.player.invincible > 0 || state.ended) return;
    state.health -= 1;
    state.player.invincible = 1;
    statusEl.textContent = "Hit taken. Shake it off.";
    if (state.health <= 0) {
      state.ended = true;
      statusEl.textContent = "Game over. Restart and try a new pattern.";
      statusEl.className = "status-line lose";
    }
  }

  function movePlayer(dt) {
    let dx = 0;
    let dy = 0;
    if (keys.has("ArrowLeft") || keys.has("KeyA")) dx -= 1;
    if (keys.has("ArrowRight") || keys.has("KeyD")) dx += 1;
    if (keys.has("ArrowUp") || keys.has("KeyW")) dy -= 1;
    if (keys.has("ArrowDown") || keys.has("KeyS")) dy += 1;
    if (dx && dy) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    const b = bounds();
    state.player.x = clamp(state.player.x + (dx * state.player.speed + state.wind) * dt, 0, b.w - state.player.w);
    state.player.y = clamp(state.player.y + dy * state.player.speed * dt, 18, b.h - state.player.h);
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - state.last) / 1000);
    state.last = now;

    if (!state.ended) {
      state.time += dt;
      state.spawnTimer -= dt;
      state.eventTimer -= dt;
      state.player.invincible = Math.max(0, state.player.invincible - dt);
      if (state.eventTimer <= 0) chooseEvent();
      if (state.spawnTimer <= 0) {
        addObject(eventKind());
        state.spawnTimer = state.event === "First Aid" ? 1.45 : Math.max(0.16, 0.72 - state.time * 0.006);
      }

      movePlayer(dt);
      const b = bounds();
      state.objects = state.objects.filter(item => {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        if (item.kind === "spark") {
          item.life -= dt;
          if (item.x <= 0 || item.x + item.w >= b.w) item.vx *= -1;
          if (item.y <= 0 || item.y + item.h >= b.h) item.vy *= -1;
          item.x = clamp(item.x, 0, b.w - item.w);
          item.y = clamp(item.y, 0, b.h - item.h);
        }
        if (item.kind === "wind") item.life -= dt;
        if (overlap(state.player, item)) {
          if (item.kind === "heart") {
            state.health = Math.min(5, state.health + 1);
            statusEl.textContent = "Health recovered. Nice catch.";
            item.life = 0;
          } else {
            hurt();
          }
        }
        const alive = item.y < b.h + 60 && item.x > -120 && item.x < b.w + 120 && (item.life === undefined || item.life > 0);
        if (!alive) item.node.remove();
        return alive;
      });
    }

    render();
    frame = requestAnimationFrame(tick);
  }

  function render() {
    survivor.style.transform = `translate(${state.player.x}px, ${state.player.y}px)`;
    survivor.style.opacity = state.player.invincible > 0 ? "0.58" : "1";
    state.objects.forEach(item => {
      item.node.style.transform = `translate(${item.x}px, ${item.y}px)${["spark", "heart"].includes(item.kind) ? " rotate(45deg)" : ""}`;
    });
    healthEl.textContent = state.health;
    timeEl.textContent = state.time.toFixed(1);
    eventEl.textContent = state.event;
  }

  let frame = requestAnimationFrame(tick);
  statusEl.className = "status-line";
  statusEl.textContent = "Stay moving and watch the floor.";
  chooseEvent();
  render();

  return () => cancelAnimationFrame(frame);
}

showScreen("hub");
