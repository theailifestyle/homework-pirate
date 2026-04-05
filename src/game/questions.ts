import puzzleBank from "./content/puzzles.json";
import { AgeBand } from "./ageBands";

export type QuestionType = "math" | "spelling";
export type CombatMode = "attack" | "defense";

export interface Question {
  id: string;
  type: QuestionType;
  combatMode: CombatMode;
  prompt: string;
  options: string[];
  answerIndex: number;
}

interface EnglishPuzzle {
  clue: string;
  options: string[];
  answer: string;
}

interface MathPuzzle {
  prompt: string;
  options: string[];
  answer: string;
}

interface PuzzleLevel {
  english: EnglishPuzzle[];
  math: MathPuzzle[];
}

type PuzzleBank = Record<string, PuzzleLevel>;

const typedPuzzleBank = puzzleBank as PuzzleBank;

function sample<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];

  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [copy[index], copy[swapIndex]] = [copy[swapIndex], copy[index]];
  }

  return copy;
}

function getLevelPuzzles(ageBand: AgeBand): PuzzleLevel {
  return typedPuzzleBank[ageBand.id] ?? typedPuzzleBank.quartermaster;
}

function createSpellingQuestion(puzzle: EnglishPuzzle): Question {
  const options = shuffle(puzzle.options);

  return {
    id: `spelling-${crypto.randomUUID()}`,
    type: "spelling",
    combatMode: "attack",
    prompt: puzzle.clue,
    options,
    answerIndex: options.findIndex((option) => option === puzzle.answer)
  };
}

function createMathQuestion(puzzle: MathPuzzle): Question {
  return {
    id: `math-${crypto.randomUUID()}`,
    type: "math",
    combatMode: "defense",
    prompt: puzzle.prompt,
    options: [...puzzle.options],
    answerIndex: puzzle.options.findIndex((option) => option === puzzle.answer)
  };
}

export function createBattleQuestions(ageBand: AgeBand): Question[] {
  const levelPuzzles = getLevelPuzzles(ageBand);

  return [
    createSpellingQuestion(sample(levelPuzzles.english)),
    createMathQuestion(sample(levelPuzzles.math)),
    Math.random() > 0.5
      ? createSpellingQuestion(sample(levelPuzzles.english))
      : createMathQuestion(sample(levelPuzzles.math))
  ];
}
