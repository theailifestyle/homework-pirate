export type CrewRole = "gunner" | "swordsman" | "deckhand";

export interface CrewRoleDefinition {
  id: CrewRole;
  label: string;
  pluralLabel: string;
  shortLabel: string;
  accent: string;
  shape: "circle" | "diamond" | "square";
  blurb: string;
}

export interface ShipTier {
  level: number;
  label: string;
}

export interface ShipUpgradeStep {
  fromLevel: number;
  toLevel: number;
  requiredRole: CrewRole | null;
  requiredCount: number;
}

export type CrewRoleCounts = Record<CrewRole, number>;

export const CREW_ROLE_DEFINITIONS: CrewRoleDefinition[] = [
  {
    id: "gunner",
    label: "Gunner",
    pluralLabel: "Gunners",
    shortLabel: "Gun",
    accent: "#ff8f66",
    shape: "circle",
    blurb: "Loads the cannons and powers the final flagship upgrade."
  },
  {
    id: "swordsman",
    label: "Swordsman",
    pluralLabel: "Swordsmen",
    shortLabel: "Blade",
    accent: "#6ce2d2",
    shape: "diamond",
    blurb: "Boards enemy ships and drives the middle upgrade."
  },
  {
    id: "deckhand",
    label: "Deckhand",
    pluralLabel: "Deckhands",
    shortLabel: "Deck",
    accent: "#f4d35e",
    shape: "square",
    blurb: "Keeps the ship running and unlocks the first upgrade."
  }
];

export const SHIP_TIERS: ShipTier[] = [
  { level: 1, label: "Skiff" },
  { level: 2, label: "Sloop" },
  { level: 3, label: "Brig" },
  { level: 4, label: "Flagship" }
];

export const SHIP_UPGRADE_PATH: ShipUpgradeStep[] = [
  { fromLevel: 1, toLevel: 2, requiredRole: null, requiredCount: 3 },
  { fromLevel: 2, toLevel: 3, requiredRole: null, requiredCount: 6 },
  { fromLevel: 3, toLevel: 4, requiredRole: null, requiredCount: 9 }
];

export function createEmptyCrewCounts(): CrewRoleCounts {
  return {
    gunner: 0,
    swordsman: 0,
    deckhand: 0
  };
}

export function getCrewRoleDefinition(role: CrewRole): CrewRoleDefinition {
  return CREW_ROLE_DEFINITIONS.find((definition) => definition.id === role) ?? CREW_ROLE_DEFINITIONS[0];
}

export function getShipTier(level: number): ShipTier {
  return SHIP_TIERS.find((tier) => tier.level === level) ?? SHIP_TIERS[0];
}

export function getShipProgress(crewByRole: CrewRoleCounts): {
  level: number;
  tier: ShipTier;
  nextUpgrade: ShipUpgradeStep | null;
} {
  const totalCrew = Object.values(crewByRole).reduce((sum, count) => sum + count, 0);
  let level = 1;

  for (const step of SHIP_UPGRADE_PATH) {
    if (level !== step.fromLevel) {
      break;
    }

    if (totalCrew >= step.requiredCount) {
      level = step.toLevel;
    } else {
      break;
    }
  }

  return {
    level,
    tier: getShipTier(level),
    nextUpgrade: SHIP_UPGRADE_PATH.find((step) => step.fromLevel === level) ?? null
  };
}

export function getMaxUpgradeCrewRequired(): number {
  return SHIP_UPGRADE_PATH[SHIP_UPGRADE_PATH.length - 1]?.requiredCount ?? 0;
}
