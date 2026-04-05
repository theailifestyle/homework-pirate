import { AGE_BANDS } from "./ageBands";
import { CREW_ROLE_DEFINITIONS } from "./crew";
import { BattleState, GameState, GameStore, RoundWinner } from "./gameState";
import { InputAction, InputController } from "./inputController";
import { Question } from "./questions";

interface GameUI {
  gameHost: HTMLDivElement;
}

interface BattleTheme {
  mode: "math" | "english";
  promptLabel: string;
}

export function createUI(root: HTMLDivElement, store: GameStore, input: InputController): GameUI {
  let autoAdvanceTimeout: number | undefined;

  root.innerHTML = `
    <div id="game-shell" class="game-shell">
      <div id="game-root" class="game-root" aria-label="3D pirate sailing game"></div>
      <div class="ui-layer">
        <section class="voyage-brief" aria-label="Voyage status">
          <div class="voyage-brief-row">
            <span class="voyage-brief-label">Treasure collected</span>
            <strong id="voyage-treasure-value" class="voyage-brief-treasure"></strong>
          </div>
          <div class="voyage-brief-row voyage-brief-row--ship">
            <span class="voyage-brief-label">Current ship</span>
            <strong id="voyage-ship-name"></strong>
            <div id="voyage-ship-tier" class="ship-tier-pips ship-tier-pips--voyage" aria-label="Ship upgrades"></div>
          </div>
          <div class="voyage-brief-row">
            <span class="voyage-brief-label">Health</span>
            <strong id="voyage-hearts-value" class="voyage-heart-row"></strong>
          </div>
        </section>
        <button id="mobile-hud-toggle" type="button" class="mobile-hud-toggle" aria-expanded="false">Settings</button>
        <button id="mobile-hud-scrim" type="button" class="mobile-hud-scrim" aria-label="Close settings"></button>
        <div id="mobile-hud-panel" class="mobile-hud-panel">
          <div class="mobile-hud-header">
            <p class="eyebrow">Sea Menu</p>
            <button id="mobile-hud-close" type="button" class="mobile-hud-close" aria-label="Close settings">Close</button>
          </div>

          <section class="brand-card hud-card">
            <p class="eyebrow">3D Pirate Sailing</p>
            <h1>Captain Cipher's Sea School</h1>
            <p id="band-summary" class="brand-copy"></p>
          </section>

          <section class="stats-card hud-card">
            <label class="picker" for="age-band">
              Crew age
              <select id="age-band"></select>
            </label>
            <div class="toggle-row">
              <span>Fight mode</span>
              <button id="fight-mode-toggle" type="button" class="toggle-button"></button>
            </div>
            <div class="stat-grid">
              <article>
                <span class="stat-label">Health</span>
                <strong id="hearts-value"></strong>
              </article>
              <article>
                <span class="stat-label">Score</span>
                <strong id="score-value"></strong>
              </article>
              <article>
                <span class="stat-label">Crew</span>
                <strong id="crew-value"></strong>
              </article>
              <article>
                <span class="stat-label">Treasure</span>
                <strong id="treasure-value"></strong>
              </article>
              <article>
                <span class="stat-label">Enemy ships</span>
                <strong id="ships-value"></strong>
              </article>
            </div>
          </section>

          <section class="ship-card hud-card">
            <div class="ship-card-top">
              <div>
                <p class="eyebrow">Ship Upgrade</p>
                <h3 id="ship-label"></h3>
              </div>
              <div id="ship-tier-pips" class="ship-tier-pips" aria-label="Ship level"></div>
            </div>
            <p id="ship-upgrade-text" class="ship-upgrade-text"></p>
            <div id="role-meter-list" class="role-meter-list"></div>
          </section>

          <section class="status-card hud-card">
            <p class="eyebrow">Captain's Log</p>
            <p id="status-text"></p>
          </section>

          <section class="tip-card hud-card">
            <p class="eyebrow">Controls</p>
            <p class="tip-compact">Collect all crew and all 5 treasure chests. Every 3 crew upgrades how your ship looks.</p>
            <p>Steer with A/D or Left/Right. Sail with W/S or Up/Down.</p>
            <p>The goal is to collect all crew and all 5 treasure chests. Crew pickups upgrade the look of your ship every 3 recruits.</p>
            <p>Fight mode is optional. If you switch it on, enemy ships can challenge your crew with English attacks and math defenses.</p>
          </section>
        </div>

        <section class="touch-controls">
          <button type="button" class="touch-button touch-button--left" data-action="left" aria-label="Turn left">
            <span class="touch-button-icon" aria-hidden="true">←</span>
            <span class="touch-button-label">Port</span>
          </button>
          <button type="button" class="touch-button touch-button--forward" data-action="forward" aria-label="Sail forward">
            <span class="touch-button-icon" aria-hidden="true">↑</span>
            <span class="touch-button-label">Sail</span>
          </button>
          <button type="button" class="touch-button touch-button--right" data-action="right" aria-label="Turn right">
            <span class="touch-button-icon" aria-hidden="true">→</span>
            <span class="touch-button-label">Starboard</span>
          </button>
          <button type="button" class="touch-button touch-button--back" data-action="back" aria-label="Reverse">
            <span class="touch-button-icon" aria-hidden="true">↓</span>
            <span class="touch-button-label">Reverse</span>
          </button>
        </section>

        <div id="modal-layer" class="modal-layer" hidden></div>
      </div>
    </div>
  `;

  const gameHost = root.querySelector<HTMLDivElement>("#game-root");
  const gameShell = root.querySelector<HTMLDivElement>("#game-shell");
  const ageSelect = root.querySelector<HTMLSelectElement>("#age-band");
  const fightModeToggle = root.querySelector<HTMLButtonElement>("#fight-mode-toggle");
  const mobileHudToggle = root.querySelector<HTMLButtonElement>("#mobile-hud-toggle");
  const mobileHudClose = root.querySelector<HTMLButtonElement>("#mobile-hud-close");
  const mobileHudScrim = root.querySelector<HTMLButtonElement>("#mobile-hud-scrim");
  const bandSummary = root.querySelector<HTMLParagraphElement>("#band-summary");
  const voyageTreasureValue = root.querySelector<HTMLElement>("#voyage-treasure-value");
  const voyageShipName = root.querySelector<HTMLElement>("#voyage-ship-name");
  const voyageShipTier = root.querySelector<HTMLElement>("#voyage-ship-tier");
  const voyageHeartsValue = root.querySelector<HTMLElement>("#voyage-hearts-value");
  const heartsValue = root.querySelector<HTMLElement>("#hearts-value");
  const scoreValue = root.querySelector<HTMLElement>("#score-value");
  const crewValue = root.querySelector<HTMLElement>("#crew-value");
  const treasureValue = root.querySelector<HTMLElement>("#treasure-value");
  const shipsValue = root.querySelector<HTMLElement>("#ships-value");
  const shipLabel = root.querySelector<HTMLHeadingElement>("#ship-label");
  const shipTierPips = root.querySelector<HTMLDivElement>("#ship-tier-pips");
  const shipUpgradeText = root.querySelector<HTMLParagraphElement>("#ship-upgrade-text");
  const roleMeterList = root.querySelector<HTMLDivElement>("#role-meter-list");
  const statusText = root.querySelector<HTMLParagraphElement>("#status-text");
  const modalLayer = root.querySelector<HTMLDivElement>("#modal-layer");
  const touchButtons = root.querySelectorAll<HTMLButtonElement>(".touch-controls button");

  if (
    !gameHost ||
    !gameShell ||
    !ageSelect ||
    !fightModeToggle ||
    !mobileHudToggle ||
    !mobileHudClose ||
    !mobileHudScrim ||
    !bandSummary ||
    !voyageTreasureValue ||
    !voyageShipName ||
    !voyageShipTier ||
    !voyageHeartsValue ||
    !heartsValue ||
    !scoreValue ||
    !crewValue ||
    !treasureValue ||
    !shipsValue ||
    !shipLabel ||
    !shipTierPips ||
    !shipUpgradeText ||
    !roleMeterList ||
    !statusText ||
    !modalLayer
  ) {
    throw new Error("UI failed to initialize.");
  }

  const refs = {
    ageSelect,
    fightModeToggle,
    bandSummary,
    voyageTreasureValue,
    voyageShipName,
    voyageShipTier,
    voyageHeartsValue,
    heartsValue,
    scoreValue,
    crewValue,
    treasureValue,
    shipsValue,
    shipLabel,
    shipTierPips,
    shipUpgradeText,
    roleMeterList,
    statusText,
    modalLayer
  };

  refs.ageSelect.innerHTML = AGE_BANDS.map((band) => {
    return `<option value="${band.id}">${band.label} (${band.ages})</option>`;
  }).join("");

  refs.ageSelect.addEventListener("change", () => {
    store.setAgeBand(refs.ageSelect.value);
  });

  const setMobileHudOpen = (open: boolean): void => {
    gameShell.classList.toggle("mobile-hud-open", open);
    mobileHudToggle.setAttribute("aria-expanded", String(open));
  };

  mobileHudToggle.addEventListener("click", () => {
    setMobileHudOpen(!gameShell.classList.contains("mobile-hud-open"));
  });

  mobileHudClose.addEventListener("click", () => {
    setMobileHudOpen(false);
  });

  mobileHudScrim.addEventListener("click", () => {
    setMobileHudOpen(false);
  });

  refs.fightModeToggle.addEventListener("click", () => {
    store.setEncountersEnabled(!store.getState().encountersEnabled);
  });

  for (const button of touchButtons) {
    bindHoldButton(button, input);
  }

  store.subscribe((state) => {
    if (state.overlayMode !== "hidden") {
      setMobileHudOpen(false);
    }

    refs.ageSelect.value = state.selectedBand.id;
    refs.fightModeToggle.textContent = state.encountersEnabled ? "On" : "Off";
    refs.fightModeToggle.setAttribute("aria-pressed", String(state.encountersEnabled));
    refs.fightModeToggle.classList.toggle("is-on", state.encountersEnabled);
    refs.bandSummary.textContent = `${state.selectedBand.label} crew, ages ${state.selectedBand.ages}. ${state.selectedBand.description}`;
    refs.heartsValue.textContent = String(state.hearts);
    refs.voyageHeartsValue.innerHTML = renderHeartIcons(state.hearts, state.selectedBand.startingHearts);
    refs.voyageHeartsValue.setAttribute("aria-label", `${state.hearts} hull hearts remaining`);
    refs.scoreValue.textContent = String(state.score);
    refs.crewValue.textContent = `${state.crew}/${state.crewGoal}`;
    refs.treasureValue.innerHTML = renderTreasureIcons(state.treasure, state.treasureGoal);
    refs.treasureValue.setAttribute("aria-label", `${state.treasure} of ${state.treasureGoal} treasure chests collected`);
    refs.voyageTreasureValue.innerHTML = renderTreasureIcons(state.treasure, state.treasureGoal);
    refs.voyageTreasureValue.setAttribute(
      "aria-label",
      `${state.treasure} of ${state.treasureGoal} treasure chests collected`
    );
    refs.shipsValue.textContent = `${state.enemiesCleared}/${state.totalEnemies}`;
    refs.shipLabel.textContent = `${state.shipLabel} Mk. ${state.shipLevel}`;
    refs.voyageShipName.textContent = `${state.shipLabel} Mk. ${state.shipLevel}`;
    refs.voyageShipTier.innerHTML = renderShipTierPips(state.shipLevel);
    refs.shipTierPips.innerHTML = renderShipTierPips(state.shipLevel);
    refs.shipUpgradeText.textContent = getUpgradeText(state);
    refs.roleMeterList.innerHTML = renderRoleMeters(state);
    refs.statusText.textContent = state.statusText;
    renderModal(refs.modalLayer, store, state, (callback, delay) => {
      window.clearTimeout(autoAdvanceTimeout);
      autoAdvanceTimeout = window.setTimeout(callback, delay);
    });

    if (state.overlayMode !== "battle-result") {
      window.clearTimeout(autoAdvanceTimeout);
    }
  });

  return { gameHost };
}

function getUpgradeText(state: GameState): string {
  if (state.nextShipUpgradeAt === null) {
    return "All crew are aboard. Your final ship look is unlocked.";
  }

  return `${Math.max(state.nextShipUpgradeAt - state.crew, 0)} more crew to upgrade your ship look.`;
}

function renderShipTierPips(shipLevel: number): string {
  return Array.from({ length: 4 }, (_, index) => {
    return `<span class="ship-tier-pip${index < shipLevel ? " is-active" : ""}"></span>`;
  }).join("");
}

function renderTreasureIcons(collected: number, goal: number): string {
  const icons = Array.from({ length: goal }, (_, index) => {
    return `<span class="treasure-icon${index < collected ? " is-collected" : ""}" aria-hidden="true">▣</span>`;
  }).join("");

  return `<span class="treasure-icons">${icons}</span>`;
}

function renderHeartIcons(remaining: number, total: number): string {
  const icons = Array.from({ length: total }, (_, index) => {
    return `<span class="heart-icon${index < remaining ? " is-filled" : ""}" aria-hidden="true">♥</span>`;
  }).join("");

  return `<span class="heart-icons">${icons}</span>`;
}

function renderRoleMeters(state: GameState): string {
  return CREW_ROLE_DEFINITIONS.map((definition) => {
    const count = state.crewByRole[definition.id];
    const isNextUpgradeRole = state.nextShipUpgradeRole === definition.id;
    const threshold = 3;
    const shapes = Array.from({ length: threshold }, (_, index) => {
      return `<span class="role-shape role-shape--${definition.shape}${index < Math.min(count, threshold) ? " is-active" : ""}" style="--role-accent:${definition.accent}"></span>`;
    }).join("");

    return `
      <article class="role-meter${isNextUpgradeRole ? " is-next-upgrade" : ""}">
        <div class="role-meter-header">
          <div class="role-title">
            <span class="role-swatch role-swatch--${definition.shape}" style="--role-accent:${definition.accent}"></span>
            <strong>${definition.label}</strong>
          </div>
          <span class="role-count">${count}/${threshold}</span>
        </div>
        <div class="role-shapes">${shapes}</div>
        <p class="role-blurb">${definition.blurb}${isNextUpgradeRole ? " This is the next ship upgrade role." : ""}</p>
      </article>
    `;
  }).join("");
}

function renderModal(
  modalLayer: HTMLDivElement,
  store: GameStore,
  state: GameState,
  scheduleAdvance: (callback: () => void, delay: number) => void
): void {
  const gameShell = modalLayer.closest(".game-shell");

  if (state.overlayMode === "hidden") {
    gameShell?.classList.remove("has-modal");
    modalLayer.hidden = true;
    modalLayer.innerHTML = "";
    return;
  }

  gameShell?.classList.add("has-modal");
  modalLayer.hidden = false;

  if ((state.overlayMode === "battle" || state.overlayMode === "battle-result") && state.battle) {
    renderBattleModal(modalLayer, store, state, scheduleAdvance);
    return;
  }

  if (state.overlayMode === "intro") {
    modalLayer.innerHTML = `
      <article class="modal-card intro-card">
        <p class="eyebrow">Voyage Goal</p>
        <h2>Collect all crew and all 5 treasure chests.</h2>
        <p class="modal-copy">Every 3 crew members upgrades how your ship looks. Fight mode is optional, and enemy ship battles are just extra challenge along the way.</p>
        <button type="button" class="continue-button">Start Sailing</button>
      </article>
    `;

    modalLayer.querySelector<HTMLButtonElement>(".continue-button")?.addEventListener("click", () => {
      store.dismissIntro();
    });
    return;
  }

  if (state.overlayMode === "victory") {
    modalLayer.innerHTML = `
      <article class="modal-card victory-card">
        <p class="eyebrow">Victory</p>
        <h2>The sea lane is safe.</h2>
        <p class="modal-copy">You sailed a ${state.shipLabel}, recruited ${state.crew}/${state.crewGoal} crew, recovered ${state.treasure}/${state.treasureGoal} treasure chests, and finished with ${state.score} points.</p>
        <button type="button" class="continue-button">Sail Again</button>
      </article>
    `;

    modalLayer.querySelector<HTMLButtonElement>(".continue-button")?.addEventListener("click", () => {
      store.restartCurrentBand();
    });
    return;
  }

  modalLayer.innerHTML = `
    <article class="modal-card defeat-card">
      <p class="eyebrow">Try Again</p>
      <h2>Your ship needs repairs.</h2>
      <p class="modal-copy">You still earned ${state.score} points, recruited ${state.crew} pirates, and recovered ${state.treasure} treasure chests. Set sail again for a rematch.</p>
      <button type="button" class="continue-button">Restart</button>
    </article>
  `;

  modalLayer.querySelector<HTMLButtonElement>(".continue-button")?.addEventListener("click", () => {
    store.restartCurrentBand();
  });
}

function renderBattleModal(
  modalLayer: HTMLDivElement,
  store: GameStore,
  state: GameState,
  scheduleAdvance: (callback: () => void, delay: number) => void
): void {
  const battle = state.battle;

  if (!battle) {
    return;
  }

  const question = battle.questions[battle.currentIndex];
  const theme = getQuestionTheme(question);
  const standings = getBattleStandings(battle);
  const duelWinner = getDuelWinner(battle);
  const resultMode = state.overlayMode === "battle-result";
  const title =
    question.combatMode === "attack"
      ? `${battle.enemyName} is in range. Attack their ship.`
      : `${battle.enemyName} fires first. Defend your ship.`;
  const resultTitle = duelWinner
    ? duelWinner === "player"
      ? `${battle.enemyName} is sinking`
      : "Your ship is taking water"
    : battle.lastRoundWinner === "player"
      ? question.combatMode === "attack"
        ? "Direct hit on their hull"
        : "Your crew blocks the attack"
      : question.combatMode === "attack"
        ? "Their crew blocks your strike"
        : "Their cannons break through";
  const resultBody = duelWinner
    ? duelWinner === "player"
      ? `Your crew wins the best-of-three duel ${standings.playerWins}-${standings.enemyWins} and the enemy ship sinks.`
      : `The enemy wins the best-of-three duel ${standings.enemyWins}-${standings.playerWins}. Your ship starts sinking before the crew recovers.`
    : battle.lastRoundWinner === "player"
      ? question.combatMode === "attack"
        ? "Correct English answer. Your attack lands on the targeted hull space."
        : "Correct math answer. Your crew defends the marked hull space."
      : question.combatMode === "attack"
        ? "Wrong English answer. Your attack misses and the enemy keeps control."
        : "Wrong math answer. The enemy attack lands on your hull.";

  modalLayer.innerHTML = `
    <article class="modal-card battle-card battle-card--${theme.mode}">
      <div class="battle-layout">
        <div class="battle-header">
          <div class="battle-title-block">
            <h2>${resultMode ? resultTitle : title}</h2>
          </div>
          ${renderBattleTracker(battle)}
        </div>
        ${renderBattleRoundStrip(battle)}
        <div class="battle-stage">
          <div class="battle-copy-block">
            ${resultMode ? "" : `<p class="battle-phase-label">${theme.promptLabel}</p>`}
            ${renderQuestionPrompt(
              question,
              resultMode ? resultBody : question.type === "math" ? "" : question.prompt,
              resultMode && question.type === "spelling" && battle.lastRoundWinner === "player"
            )}
          </div>
          ${
            resultMode
              ? `<p class="battle-auto-advance">${duelWinner ? "Sailing back to the sea..." : "Rolling into the next exchange..."}</p>`
              : `<div class="answer-grid answer-grid--${theme.mode}">
                  ${question.options
                    .map((option, index) => {
                      return `<button type="button" class="answer-button answer-button--plank answer-button--${theme.mode}" data-answer="${index}">${option}</button>`;
                    })
                    .join("")}
                </div>`
          }
        </div>
      </div>
    </article>
  `;

  if (resultMode) {
    scheduleAdvance(() => {
      store.advanceBattle();
    }, duelWinner ? 2600 : 1800);
    return;
  }

  const answerButtons = modalLayer.querySelectorAll<HTMLButtonElement>("[data-answer]");
  for (const button of answerButtons) {
    button.addEventListener("click", () => {
      store.answerQuestion(Number(button.dataset.answer));
    });
  }
}

function renderBattleTracker(battle: BattleState): string {
  const enemyTokens = battle.questions.map((_, index) => {
    const winner = battle.roundWinners[index];
    const mark = winner === "player" ? "cross" : winner === "enemy" ? "check" : "empty";
    return `<span class="battle-token battle-token--${mark}">${mark === "cross" ? "✕" : mark === "check" ? "✓" : ""}</span>`;
  }).join("");
  const playerTokens = battle.questions.map((_, index) => {
    const winner = battle.roundWinners[index];
    const mark = winner === "enemy" ? "cross" : winner === "player" ? "check" : "empty";
    return `<span class="battle-token battle-token--${mark}">${mark === "cross" ? "✕" : mark === "check" ? "✓" : ""}</span>`;
  }).join("");

  return `
    <div class="battle-progress battle-progress--duel">
      <div class="progress-group">
        <div class="progress-icons">${enemyTokens}</div>
      </div>
      <div class="progress-group">
        <div class="progress-icons">${playerTokens}</div>
      </div>
    </div>
  `;
}

function renderBattleRoundStrip(battle: BattleState): string {
  return `
    <div class="battle-strip">
      ${battle.questions
        .map((_, index) => {
          const winner = battle.roundWinners[index];
          const current = index === battle.currentIndex;
          const mark = !winner ? "" : winner === "player" ? "✓" : "✕";

          return `
            <div class="round-chip${current ? " is-current" : ""}${winner ? ` is-${winner}` : ""}">
              <span class="round-chip-mark">${mark}</span>
            </div>
          `;
        })
        .join("")}
    </div>
  `;
}

function getBattleStandings(battle: BattleState): { playerWins: number; enemyWins: number } {
  return {
    playerWins: battle.roundWinners.filter((winner) => winner === "player").length,
    enemyWins: battle.roundWinners.filter((winner) => winner === "enemy").length
  };
}

function getDuelWinner(battle: BattleState): RoundWinner | null {
  const { playerWins, enemyWins } = getBattleStandings(battle);

  if (playerWins >= 2) {
    return "player";
  }

  if (enemyWins >= 2) {
    return "enemy";
  }

  if (battle.currentIndex >= battle.questions.length - 1 && battle.roundWinners.length === battle.questions.length) {
    return playerWins > enemyWins ? "player" : "enemy";
  }

  return null;
}

function getQuestionTheme(question: Question): BattleTheme {
  if (question.type === "math") {
    return {
      mode: "math",
      promptLabel: "Choose the right number to block the enemy blast."
    };
  }

  return {
    mode: "english",
    promptLabel: "Choose the correct English answer to hit their hull."
  };
}

function renderQuestionPrompt(question: Question, body: string, revealAnswer = false): string {
  if (question.type === "math") {
    const equation = question.prompt.replace("How much is ", "").replace("?", "");

    return `
      <div class="question-panel question-panel--math">
        <div class="question-chip">${equation}</div>
        <p class="modal-copy">${body}</p>
      </div>
    `;
  }

  const answer = question.options[question.answerIndex];
  const letters = (revealAnswer ? answer : scrambleLetters(answer))
    .slice(0, 10)
    .split("")
    .map((letter) => `<span class="letter-tile">${letter.toUpperCase()}</span>`)
    .join("");

  return `
    <div class="question-panel question-panel--english">
      <div class="letter-rack">${letters}</div>
      <p class="modal-copy">${body}</p>
    </div>
  `;
}

function scrambleLetters(word: string): string {
  if (word.length < 2) {
    return word;
  }

  const letters = word.split("");
  let candidate = word;

  for (let attempt = 0; attempt < 8 && candidate === word; attempt += 1) {
    for (let index = letters.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [letters[index], letters[swapIndex]] = [letters[swapIndex], letters[index]];
    }

    candidate = letters.join("");
  }

  if (candidate === word) {
    const rotated = `${word.slice(1)}${word[0]}`;
    return rotated === word ? word.split("").reverse().join("") : rotated;
  }

  return candidate;
}

function bindHoldButton(button: HTMLButtonElement, input: InputController): void {
  const action = button.dataset.action as InputAction | undefined;

  if (!action) {
    return;
  }

  const setActive = (active: boolean): void => {
    input.setAction(action, active);
    button.classList.toggle("is-pressed", active);
  };

  button.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    setActive(true);
  });

  button.addEventListener(
    "touchstart",
    (event) => {
      event.preventDefault();
      setActive(true);
    },
    { passive: false }
  );

  button.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  button.addEventListener("pointerup", () => {
    setActive(false);
  });

  button.addEventListener("pointerleave", () => {
    setActive(false);
  });

  button.addEventListener("pointercancel", () => {
    setActive(false);
  });

  button.addEventListener(
    "touchend",
    (event) => {
      event.preventDefault();
      setActive(false);
    },
    { passive: false }
  );

  button.addEventListener(
    "touchcancel",
    (event) => {
      event.preventDefault();
      setActive(false);
    },
    { passive: false }
  );
}
