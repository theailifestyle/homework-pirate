import { AGE_BANDS, AgeBand, getAgeBand } from "./ageBands";
import {
  CrewRole,
  CrewRoleCounts,
  createEmptyCrewCounts,
  getMaxUpgradeCrewRequired,
  getCrewRoleDefinition,
  getShipProgress
} from "./crew";
import { Question, createBattleQuestions } from "./questions";

export type OverlayMode = "hidden" | "intro" | "battle" | "battle-result" | "victory" | "gameover";
export type RoundWinner = "player" | "enemy";

export interface BattleState {
  enemyId: string;
  enemyName: string;
  questions: Question[];
  currentIndex: number;
  answers: number[];
  roundWinners: RoundWinner[];
  lastCorrect: boolean | null;
  lastRoundWinner: RoundWinner | null;
}

export interface GameState {
  sessionId: number;
  selectedBand: AgeBand;
  encountersEnabled: boolean;
  hearts: number;
  score: number;
  crew: number;
  crewGoal: number;
  treasure: number;
  treasureGoal: number;
  crewByRole: CrewRoleCounts;
  enemiesCleared: number;
  totalEnemies: number;
  shipLevel: number;
  shipLabel: string;
  nextShipUpgradeRole: CrewRole | null;
  nextShipUpgradeAt: number | null;
  overlayMode: OverlayMode;
  statusText: string;
  battle?: BattleState;
  clearedEnemyIds: string[];
  recruitedCrewIds: string[];
  collectedTreasureIds: string[];
}

type Listener = (state: GameState) => void;

function createState(ageBand: AgeBand, sessionId: number): GameState {
  const crewByRole = createEmptyCrewCounts();
  const shipProgress = getShipProgress(crewByRole);
  const crewGoal = Math.max(ageBand.crewGoal, getMaxUpgradeCrewRequired());
  const treasureGoal = 5;

  return {
    sessionId,
    selectedBand: ageBand,
    encountersEnabled: false,
    hearts: ageBand.startingHearts,
    score: 0,
    crew: 0,
    crewGoal,
    treasure: 0,
    treasureGoal,
    crewByRole,
    enemiesCleared: 0,
    totalEnemies: ageBand.enemyCount,
    shipLevel: shipProgress.level,
    shipLabel: shipProgress.tier.label,
    nextShipUpgradeRole: shipProgress.nextUpgrade?.requiredRole ?? null,
    nextShipUpgradeAt: shipProgress.nextUpgrade?.requiredCount ?? null,
    overlayMode: "intro",
    statusText:
      "Collect all crew and all 5 treasure chests. Every 3 crew upgrades how your ship looks.",
    clearedEnemyIds: [],
    recruitedCrewIds: [],
    collectedTreasureIds: []
  };
}

export class GameStore {
  private listeners = new Set<Listener>();

  private state = createState(AGE_BANDS[1], 1);

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);

    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): GameState {
    return this.state;
  }

  setAgeBand(id: string): void {
    this.state = createState(getAgeBand(id), this.state.sessionId + 1);
    this.emit();
  }

  restartCurrentBand(): void {
    this.setAgeBand(this.state.selectedBand.id);
  }

  dismissIntro(): void {
    if (this.state.overlayMode !== "intro") {
      return;
    }

    this.state = {
      ...this.state,
      overlayMode: "hidden",
      statusText: "Collect all crew and all 5 treasure chests. Every 3 crew upgrades how your ship looks."
    };
    this.emit();
  }

  setEncountersEnabled(enabled: boolean): void {
    const statusText = enabled
      ? "Fight mode on. Enemy ships can challenge your crew while you collect all crew and treasure."
      : "Fight mode off. Sail freely while you collect all crew and all 5 treasure chests.";

    this.state = {
      ...this.state,
      encountersEnabled: enabled,
      statusText
    };
    this.emit();
  }

  recruitCrewMember(crewId: string, role: CrewRole): void {
    if (this.state.recruitedCrewIds.includes(crewId)) {
      return;
    }

    const nextCrew = this.state.crew + 1;
    const crewByRole = {
      ...this.state.crewByRole,
      [role]: this.state.crewByRole[role] + 1
    };
    const currentProgress = getShipProgress(this.state.crewByRole);
    const nextProgress = getShipProgress(crewByRole);
    const overlayMode = nextCrew >= this.state.crewGoal && this.state.treasure >= this.state.treasureGoal ? "victory" : this.state.overlayMode;
    const roleLabel = getCrewRoleDefinition(role).label;
    let statusText =
      overlayMode === "victory"
        ? `Voyage complete. Your ${nextProgress.tier.label} has every crew member aboard and all ${this.state.treasureGoal} treasure chests secured.`
        : `${roleLabel} aboard. Your crew grows stronger for the voyage ahead.`;

    if (overlayMode !== "victory" && nextProgress.level > currentProgress.level) {
      statusText = `Ship upgrade unlocked. Your ${currentProgress.tier.label} now looks more like a ${nextProgress.tier.label}.`;
    } else if (overlayMode !== "victory" && nextCrew >= this.state.crewGoal) {
      statusText = `All crew are aboard. Recover ${Math.max(this.state.treasureGoal - this.state.treasure, 0)} more treasure chest${this.state.treasureGoal - this.state.treasure === 1 ? "" : "s"} to finish the voyage.`;
    }

    this.state = {
      ...this.state,
      crew: nextCrew,
      score: this.state.score + 60,
      crewByRole,
      shipLevel: nextProgress.level,
      shipLabel: nextProgress.tier.label,
      nextShipUpgradeRole: nextProgress.nextUpgrade?.requiredRole ?? null,
      nextShipUpgradeAt: nextProgress.nextUpgrade?.requiredCount ?? null,
      overlayMode,
      recruitedCrewIds: [...this.state.recruitedCrewIds, crewId],
      statusText
    };
    this.emit();
  }

  collectTreasureChest(treasureId: string): void {
    if (this.state.collectedTreasureIds.includes(treasureId)) {
      return;
    }

    const nextTreasure = this.state.treasure + 1;
    const overlayMode = this.state.crew >= this.state.crewGoal && nextTreasure >= this.state.treasureGoal ? "victory" : this.state.overlayMode;
    const remaining = Math.max(this.state.treasureGoal - nextTreasure, 0);
    const statusText =
      overlayMode === "victory"
        ? `Voyage complete. Every crew member is aboard and all ${this.state.treasureGoal} treasure chests are secured.`
        : remaining === 0
          ? `All treasure chests are aboard. Recruit ${Math.max(this.state.crewGoal - this.state.crew, 0)} more crew to finish the voyage.`
          : `Treasure recovered. ${remaining} more chest${remaining === 1 ? "" : "s"} to go.`;

    this.state = {
      ...this.state,
      treasure: nextTreasure,
      score: this.state.score + 90,
      overlayMode,
      collectedTreasureIds: [...this.state.collectedTreasureIds, treasureId],
      statusText
    };
    this.emit();
  }

  startBattle(enemyId: string, enemyName: string): void {
    if (!this.state.encountersEnabled || this.state.overlayMode !== "hidden" || this.state.clearedEnemyIds.includes(enemyId)) {
      return;
    }

    this.state = {
      ...this.state,
      overlayMode: "battle",
      statusText: `${enemyName} has pulled alongside. Answer carefully before the cannons fire.`,
      battle: {
        enemyId,
        enemyName,
        questions: createBattleQuestions(this.state.selectedBand),
        currentIndex: 0,
        answers: [],
        roundWinners: [],
        lastCorrect: null,
        lastRoundWinner: null
      }
    };
    this.emit();
  }

  answerQuestion(answerIndex: number): void {
    const { battle } = this.state;

    if (!battle || this.state.overlayMode !== "battle") {
      return;
    }

    const currentQuestion = battle.questions[battle.currentIndex];
    const correct = answerIndex === currentQuestion.answerIndex;
    const roundWinner: RoundWinner = correct ? "player" : "enemy";

    this.state = {
      ...this.state,
      score: this.state.score + (correct ? 120 : 25),
      overlayMode: "battle-result",
      battle: {
        ...battle,
        answers: [...battle.answers, answerIndex],
        roundWinners: [...battle.roundWinners, roundWinner],
        lastCorrect: correct,
        lastRoundWinner: roundWinner
      }
    };
    this.emit();
  }

  advanceBattle(): void {
    const { battle } = this.state;

    if (!battle || this.state.overlayMode !== "battle-result") {
      return;
    }

    const playerWins = battle.roundWinners.filter((winner) => winner === "player").length;
    const enemyWins = battle.roundWinners.filter((winner) => winner === "enemy").length;
    const duelDecided = playerWins >= 2 || enemyWins >= 2 || battle.currentIndex >= battle.questions.length - 1;

    if (!duelDecided) {
      this.state = {
        ...this.state,
        overlayMode: "battle",
        battle: {
          ...battle,
          currentIndex: battle.currentIndex + 1,
          lastCorrect: null
        }
      };
      this.emit();
      return;
    }

    this.resolveBattle();
  }

  private resolveBattle(): void {
    const { battle } = this.state;

    if (!battle) {
      return;
    }

    const playerWins = battle.roundWinners.filter((winner) => winner === "player").length;
    const enemyWins = battle.roundWinners.filter((winner) => winner === "enemy").length;
    const correctCount = battle.answers.reduce((count, answer, index) => {
      return count + Number(answer === battle.questions[index].answerIndex);
    }, 0);

    const playerWonDuel = playerWins > enemyWins;
    const clearedEnemyIds = playerWonDuel ? [...this.state.clearedEnemyIds, battle.enemyId] : this.state.clearedEnemyIds;
    const enemiesCleared = this.state.enemiesCleared + Number(playerWonDuel);
    let hearts = this.state.hearts;
    let score = this.state.score;
    const crew = this.state.crew;
    const treasure = this.state.treasure;
    let statusText = "";

    if (playerWonDuel && correctCount === battle.questions.length) {
      score += 240;
      statusText = `${battle.enemyName} sinks beneath the waves after your crew sweeps the duel.`;
    } else if (playerWonDuel) {
      score += 120;
      statusText = `${battle.enemyName} loses the best-of-three duel and starts sinking below the waves.`;
    } else {
      hearts -= 1;
      statusText = `${battle.enemyName} wins the duel. Your ship takes damage and loses 1 health.`;
    }

    let overlayMode: OverlayMode = "hidden";

    if (hearts <= 0) {
      overlayMode = "gameover";
    } else if (crew >= this.state.crewGoal && treasure >= this.state.treasureGoal) {
      overlayMode = "victory";
      statusText = `Voyage complete. Your ${this.state.shipLabel} has all crew aboard and all ${this.state.treasureGoal} treasure chests secured.`;
    } else if (crew >= this.state.crewGoal) {
      statusText = `All crew are aboard. Recover ${this.state.treasureGoal - treasure} more treasure chest${this.state.treasureGoal - treasure === 1 ? "" : "s"} to finish the voyage.`;
    } else if (treasure >= this.state.treasureGoal) {
      statusText = `All treasure is aboard. Recruit ${this.state.crewGoal - crew} more crew to finish the voyage.`;
    }

    this.state = {
      ...this.state,
      hearts,
      score,
      crew,
      enemiesCleared,
      overlayMode,
      statusText,
      clearedEnemyIds,
      battle: undefined
    };
    this.emit();
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }
}
