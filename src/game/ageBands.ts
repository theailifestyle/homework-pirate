export interface AgeBand {
  id: string;
  label: string;
  ages: string;
  description: string;
  enemyCount: number;
  startingHearts: number;
  crewGoal: number;
}

export const AGE_BANDS: AgeBand[] = [
  {
    id: "deckhand",
    label: "Deckhand",
    ages: "2-4",
    description:
      "Gentle sailing rounds with simple addition, subtraction, and easy spelling choices.",
    enemyCount: 6,
    startingHearts: 4,
    crewGoal: 9
  },
  {
    id: "quartermaster",
    label: "Quartermaster",
    ages: "5-6",
    description:
      "Balanced school-age sailing with multiplication, division, and stronger word recognition.",
    enemyCount: 6,
    startingHearts: 3,
    crewGoal: 9
  },
  {
    id: "navigator",
    label: "Navigator",
    ages: "7-9",
    description:
      "Sharper pirate duels with multi-step arithmetic and more advanced spelling challenges.",
    enemyCount: 6,
    startingHearts: 3,
    crewGoal: 9
  }
];

export function getAgeBand(id: string): AgeBand {
  return AGE_BANDS.find((band) => band.id === id) ?? AGE_BANDS[1];
}
