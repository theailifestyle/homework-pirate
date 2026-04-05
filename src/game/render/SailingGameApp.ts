import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { CrewRole, getCrewRoleDefinition } from "../crew";
import { GameStore } from "../gameState";
import { InputController } from "../inputController";

interface EnemyShip {
  id: string;
  name: string;
  mesh: THREE.Group;
  wake: THREE.Group;
  wakeRings: THREE.Mesh[];
  center: THREE.Vector3;
  orbitRadius: number;
  angle: number;
  speed: number;
  colliderRadius: number;
}

interface IslandObstacle {
  center: THREE.Vector3;
  radius: number;
  mesh: THREE.Group;
}

interface CrewPickup {
  id: string;
  role: CrewRole;
  mesh: THREE.Group;
  colliderRadius: number;
  bobOffset: number;
}

interface TreasureChest {
  id: string;
  mesh: THREE.Group;
  colliderRadius: number;
  bobOffset: number;
}

const PLAYER_SHIP_IMPORT_TUNING = {
  rotationY: -Math.PI / 2,
  targetLength: 8.2,
  waterlineLift: 0.7
};

const PLAYER_SHIP_LEVEL_LENGTHS: Record<number, number> = {
  1: 8.1,
  2: 9.1,
  3: 10.0,
  4: 10.6
};

const ENEMY_SHIP_IMPORT_TUNING = {
  targetLength: 8.8,
  waterlineLift: 0.7
};

const ENEMY_SHIP_WATERLINE_Y = 0.44;

const PLAYER_SHIP_MODEL_PATHS: Record<number, string[]> = {
  1: ["/models/player-ship-1.glb", "/models/player-ship.glb"],
  2: ["/models/player-ship-2.glb"],
  3: ["/models/player-ship-3.glb"],
  4: ["/models/player-ship-4.glb"]
};

const ENEMY_SHIP_MODEL_PATHS = ["/models/british-ship.glb", "/models/french-ship.glb"];

const ENEMY_SHIP_ROTATIONS: Record<string, number> = {
  "/models/british-ship.glb": -Math.PI / 2,
  "/models/french-ship.glb": -Math.PI / 2
};

const CREW_PICKUP_MODEL_PATHS: Partial<Record<CrewRole, string>> = {
  gunner: "/models/gunner.glb",
  swordsman: "/models/swordsman.glb",
  deckhand: "/models/deckhand.glb"
};

const CAPTAIN_FACE_PATHS: readonly string[] = [];

const WORLD_EDGE = 104;

const CREW_PICKUP_IMPORT_TUNING: Record<CrewRole, { rotationY: number; targetLength: number; waterlineLift: number }> = {
  gunner: { rotationY: -Math.PI / 2, targetLength: 1.9, waterlineLift: 0.05 },
  swordsman: { rotationY: -Math.PI / 2, targetLength: 1.9, waterlineLift: 0.05 },
  deckhand: { rotationY: -Math.PI / 2, targetLength: 1.9, waterlineLift: 0.05 }
};

export class SailingGameApp {
  private readonly gltfLoader = new GLTFLoader();

  private readonly textureLoader = new THREE.TextureLoader();

  private readonly scene = new THREE.Scene();

  private readonly camera = new THREE.PerspectiveCamera(55, 1, 0.1, 500);

  private readonly renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });

  private readonly clock = new THREE.Clock();

  private readonly oceanGeometry = new THREE.PlaneGeometry(520, 520, 156, 156);

  private readonly ocean = new THREE.Mesh(
    this.oceanGeometry,
    new THREE.MeshStandardMaterial({
      color: 0x1f7fad,
      metalness: 0.08,
      roughness: 0.68
    })
  );

  private readonly wake = new THREE.Group();

  private readonly wakeRings: THREE.Mesh[] = [];

  private readonly playerShipRoot = new THREE.Group();

  private readonly captainRoot = new THREE.Group();

  private readonly baseOceanHeights: number[] = [];

  private readonly shipPosition = new THREE.Vector3(0, 0.4, 0);

  private readonly upAxis = new THREE.Vector3(0, 1, 0);

  private readonly travelVector = new THREE.Vector3();

  private readonly chaseOffset = new THREE.Vector3(0, 7.2, -11.5);

  private readonly unsubscribe: () => void;

  private enemies: EnemyShip[] = [];

  private crewPickups: CrewPickup[] = [];

  private treasureChests: TreasureChest[] = [];

  private islands: IslandObstacle[] = [];

  private rocks: IslandObstacle[] = [];

  private playerShipVisual?: THREE.Group;

  private readonly modelAssetPromises = new Map<string, Promise<THREE.Group | null>>();

  private captainFacePromise?: Promise<Array<THREE.Texture | null>>;

  private playerShipLoadToken = 0;

  private currentShipLevel = 1;

  private sessionId = 0;

  private animationFrame = 0;

  private shipHeading = 0;

  private shipSpeed = 0;

  constructor(
    private readonly host: HTMLDivElement,
    private readonly store: GameStore,
    private readonly input: InputController
  ) {
    this.scene.background = new THREE.Color("#8fd8fb");
    this.scene.fog = new THREE.Fog("#8fd8fb", 34, 170);

    this.camera.position.set(0, 8.5, 13.5);
    this.camera.lookAt(0, 0, 0);

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.host.innerHTML = "";
    this.host.appendChild(this.renderer.domElement);

    this.setupScene();
    this.sessionId = this.store.getState().sessionId;

    this.unsubscribe = this.store.subscribe((state) => {
      if (state.sessionId !== this.sessionId) {
        this.rebuildWorld();
      }

      if (state.shipLevel !== this.currentShipLevel) {
        void this.refreshPlayerShip(state.shipLevel);
      }
    });

    this.rebuildWorld();
    this.handleResize();
    window.addEventListener("resize", this.handleResize);
    void this.refreshCaptainFace();
  }

  start(): void {
    const tick = (): void => {
      this.update();
      this.renderer.render(this.scene, this.camera);
      this.animationFrame = window.requestAnimationFrame(tick);
    };

    tick();
  }

  dispose(): void {
    window.cancelAnimationFrame(this.animationFrame);
    window.removeEventListener("resize", this.handleResize);
    this.unsubscribe();
    this.input.dispose();
    this.renderer.dispose();
  }

  private readonly handleResize = (): void => {
    const width = this.host.clientWidth || window.innerWidth;
    const height = this.host.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private setupScene(): void {
    const ambient = new THREE.AmbientLight(0xffffff, 1.8);
    this.scene.add(ambient);

    const skyFill = new THREE.HemisphereLight(0xdff6ff, 0x1c5c76, 1.15);
    this.scene.add(skyFill);

    const sunlight = new THREE.DirectionalLight(0xfff2cb, 2.35);
    sunlight.position.set(14, 18, 10);
    this.scene.add(sunlight);

    const rimLight = new THREE.DirectionalLight(0x8ecfff, 1.05);
    rimLight.position.set(-10, 8, -14);
    this.scene.add(rimLight);

    const fillLight = new THREE.DirectionalLight(0xffd8a6, 0.65);
    fillLight.position.set(2, 6, 14);
    this.scene.add(fillLight);

    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(160, 32, 32),
      new THREE.MeshBasicMaterial({ color: 0xbfe8ff, side: THREE.BackSide })
    );
    this.scene.add(skyDome);

    this.ocean.rotation.x = -Math.PI / 2;
    this.scene.add(this.ocean);

    const positions = this.oceanGeometry.attributes.position;
    for (let index = 0; index < positions.count; index += 1) {
      this.baseOceanHeights.push(positions.getY(index));
    }

    const islandPositions = [
      new THREE.Vector3(-72, 0.25, -66),
      new THREE.Vector3(-34, 0.25, -74),
      new THREE.Vector3(18, 0.25, -70),
      new THREE.Vector3(70, 0.25, -58),
      new THREE.Vector3(-82, 0.25, -8),
      new THREE.Vector3(-46, 0.25, 18),
      new THREE.Vector3(4, 0.25, -18),
      new THREE.Vector3(54, 0.25, 12),
      new THREE.Vector3(82, 0.25, 40),
      new THREE.Vector3(-70, 0.25, 62),
      new THREE.Vector3(-12, 0.25, 76),
      new THREE.Vector3(42, 0.25, 72)
    ];

    for (const islandPosition of islandPositions) {
      const island = createIsland();
      island.position.copy(islandPosition);
      this.scene.add(island);
      this.islands.push({
        center: islandPosition.clone(),
        radius: 5.9,
        mesh: island
      });
    }

    const rockPositions = [
      new THREE.Vector3(-60, 0.18, -34),
      new THREE.Vector3(-22, 0.18, -52),
      new THREE.Vector3(22, 0.18, -50),
      new THREE.Vector3(58, 0.18, -30),
      new THREE.Vector3(-84, 0.18, 22),
      new THREE.Vector3(-54, 0.18, -4),
      new THREE.Vector3(-24, 0.18, 10),
      new THREE.Vector3(18, 0.18, 26),
      new THREE.Vector3(48, 0.18, -2),
      new THREE.Vector3(74, 0.18, 16),
      new THREE.Vector3(-36, 0.18, 54),
      new THREE.Vector3(4, 0.18, 56),
      new THREE.Vector3(34, 0.18, 44),
      new THREE.Vector3(68, 0.18, 62)
    ];

    for (const rockPosition of rockPositions) {
      const safeCenter = this.findObstaclePlacement(rockPosition, 2.2, 4.6);
      const rock = createRock();
      rock.position.copy(safeCenter);
      this.scene.add(rock);
      this.rocks.push({
        center: safeCenter,
        radius: 2.2,
        mesh: rock
      });
    }

    this.scene.add(this.playerShipRoot);
    this.playerShipRoot.add(this.captainRoot);
    this.scene.add(this.wake);

    const wakeMaterial = new THREE.MeshBasicMaterial({
      color: 0xd8f3ff,
      transparent: true,
      opacity: 0.28
    });

    for (let index = 0; index < 3; index += 1) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.05, 32), wakeMaterial);
      ring.rotation.x = -Math.PI / 2;
      this.wake.add(ring);
      this.wakeRings.push(ring);
    }
  }

  private rebuildWorld(): void {
    const state = this.store.getState();
    this.sessionId = state.sessionId;
    this.input.clear();
    this.shipHeading = 0;
    this.shipSpeed = 0;
    this.shipPosition.set(0, 0.4, 0);

    for (const enemy of this.enemies) {
      this.scene.remove(enemy.mesh);
      this.scene.remove(enemy.wake);
    }
    for (const crew of this.crewPickups) {
      this.scene.remove(crew.mesh);
    }
    for (const treasure of this.treasureChests) {
      this.scene.remove(treasure.mesh);
    }

    this.enemies = [];
    this.crewPickups = [];
    this.treasureChests = [];

    void this.refreshPlayerShip(state.shipLevel);
    this.spawnEnemies(state.totalEnemies);
    this.spawnCrew(state.crewGoal);
    this.spawnTreasure(state.treasureGoal);
    this.syncStoreEntities();
    this.updateShipTransform();
    void this.refreshCaptainFace();
  }

  private async refreshPlayerShip(level: number): Promise<void> {
    this.currentShipLevel = level;
    this.playerShipLoadToken += 1;
    const loadToken = this.playerShipLoadToken;

    if (this.playerShipVisual) {
      this.playerShipRoot.remove(this.playerShipVisual);
    }

    this.playerShipVisual = createShip({
      level,
      hullColor: 0x7d5130,
      trimColor: 0xcda15a,
      sailColor: 0xf8f1d9,
      flagColor: 0x128b70,
      enemy: false
    });
    this.playerShipRoot.add(this.playerShipVisual);
    this.updateShipTransform();

    const importedShip = await this.loadPlayerShipAsset(level);

    if (!importedShip || loadToken !== this.playerShipLoadToken) {
      return;
    }

    if (this.playerShipVisual) {
      this.playerShipRoot.remove(this.playerShipVisual);
    }

    this.playerShipVisual = importedShip;
    this.playerShipRoot.add(this.playerShipVisual);
    this.updateShipTransform();
  }

  private spawnEnemies(totalEnemies: number): void {
    const names = [
      "Barnacle Becky",
      "Captain Crosswind",
      "Admiral Brine",
      "Scarlet Wake",
      "Iron Gull",
      "Stormy Scribbler"
    ];
    const spawnCenters = [
      new THREE.Vector3(-64, 0.4, -24),
      new THREE.Vector3(-18, 0.4, -8),
      new THREE.Vector3(34, 0.4, -32),
      new THREE.Vector3(-52, 0.4, 44),
      new THREE.Vector3(12, 0.4, 56),
      new THREE.Vector3(70, 0.4, 22)
    ];
    const sessionId = this.sessionId;

    for (let index = 0; index < totalEnemies; index += 1) {
      const mesh = createShip({
        level: 2 + (index % 2),
        hullColor: 0x692d44,
        trimColor: 0xbe7351,
        sailColor: 0xf6e6d3,
        flagColor: 0xc83c58,
        enemy: true
      });
      const { wake, rings } = createWakeGroup();
      const angle = 0.5 + index * 0.9;
      const center = spawnCenters[index % spawnCenters.length].clone();
      const enemy: EnemyShip = {
        id: `enemy-${index + 1}`,
        name: names[index % names.length],
        mesh,
        wake,
        wakeRings: rings,
        center,
        orbitRadius: 8.8 + (index % 3) * 2.2,
        angle,
        speed: 0.22 + (index % 3) * 0.025,
        colliderRadius: 4.2
      };

      this.setEnemyTransform(enemy, 0);
      this.scene.add(mesh);
      this.scene.add(wake);
      this.enemies.push(enemy);
      void this.refreshEnemyShip(enemy, index, sessionId);
    }
  }

  private spawnCrew(totalCrew: number): void {
    const roles: CrewRole[] = ["deckhand", "swordsman", "gunner"];
    const sessionId = this.sessionId;
    const crewSpots = [
      new THREE.Vector3(-90, 0.78, -46),
      new THREE.Vector3(-66, 0.78, 42),
      new THREE.Vector3(-22, 0.78, -28),
      new THREE.Vector3(-4, 0.78, 84),
      new THREE.Vector3(28, 0.78, -86),
      new THREE.Vector3(30, 0.78, 30),
      new THREE.Vector3(52, 0.78, 86),
      new THREE.Vector3(82, 0.78, -12),
      new THREE.Vector3(92, 0.78, 56)
    ];

    for (let index = 0; index < totalCrew; index += 1) {
      const role = roles[index % roles.length];
      const mesh = createCrewPickup(role, index);
      const spawnPoint = crewSpots[index % crewSpots.length].clone();
      this.moveToOpenWater(spawnPoint, 8.4);
      mesh.position.copy(spawnPoint);
      this.scene.add(mesh);
      this.crewPickups.push({
        id: `crew-${index + 1}`,
        role,
        mesh,
        colliderRadius: 2.7,
        bobOffset: index * 0.62
      });
      void this.refreshCrewPickup(this.crewPickups[this.crewPickups.length - 1], sessionId);
    }
  }

  private spawnTreasure(totalTreasure: number): void {
    const beachAngles = [0.4, 1.45, -0.55, 2.2, -1.3];

    for (let index = 0; index < totalTreasure; index += 1) {
      const island = this.islands[index % this.islands.length];
      const angle = beachAngles[index % beachAngles.length];
      const mesh = createTreasureChest(index);
      const spawnPoint = new THREE.Vector3(
        island.center.x + Math.cos(angle) * (island.radius + 2.6),
        0.76,
        island.center.z + Math.sin(angle) * (island.radius + 2.6)
      );
      this.moveToOpenWater(spawnPoint, 6.2);
      mesh.position.copy(spawnPoint);
      this.scene.add(mesh);
      this.treasureChests.push({
        id: `treasure-${index + 1}`,
        mesh,
        colliderRadius: 2.5,
        bobOffset: index * 0.78
      });
    }
  }

  private update(): void {
    const delta = Math.min(this.clock.getDelta(), 0.033);
    const elapsed = this.clock.elapsedTime;
    const state = this.store.getState();

    this.animateOcean(elapsed);
    this.animateCrew(elapsed);
    this.animateTreasure(elapsed);
    this.syncStoreEntities();

    if (state.overlayMode === "hidden") {
      this.updateShipMovement(delta);
      this.resolvePlayerNavigation();
      this.updateEnemies(delta, elapsed);
      this.checkEnemyEncounters();
      this.resolveShipSeparation(state.encountersEnabled);
      this.checkCrewCollection();
      this.checkTreasureCollection();
    } else {
      this.shipSpeed *= 0.92;
    }

    this.updateShipTransform();
    this.updateCamera(delta);
    this.updateWake(elapsed);
  }

  private animateOcean(elapsed: number): void {
    const positions = this.oceanGeometry.attributes.position;

    for (let index = 0; index < positions.count; index += 1) {
      const x = positions.getX(index);
      const z = positions.getZ(index);
      const wave = Math.sin(elapsed * 1.45 + x * 0.18) * 0.16 + Math.cos(elapsed * 1.15 + z * 0.22) * 0.15;
      positions.setY(index, this.baseOceanHeights[index] + wave);
    }

    positions.needsUpdate = true;
    this.oceanGeometry.computeVertexNormals();
  }

  private animateCrew(elapsed: number): void {
    for (const pickup of this.crewPickups) {
      if (!pickup.mesh.visible) {
        continue;
      }

      pickup.mesh.position.y = 0.8 + Math.sin(elapsed * 1.9 + pickup.bobOffset) * 0.18;
      pickup.mesh.rotation.y += 0.014;
    }
  }

  private animateTreasure(elapsed: number): void {
    for (const chest of this.treasureChests) {
      if (!chest.mesh.visible) {
        continue;
      }

      chest.mesh.position.y = 0.76 + Math.sin(elapsed * 1.6 + chest.bobOffset) * 0.14;
      chest.mesh.rotation.y += 0.01;
    }
  }

  private updateShipMovement(delta: number): void {
    const steer = Number(this.input.isDown("right")) - Number(this.input.isDown("left"));
    const throttle = Number(this.input.isDown("forward")) - Number(this.input.isDown("back"));

    this.shipHeading -= steer * delta * (1.55 + Math.abs(this.shipSpeed) * 0.035);
    this.shipSpeed += throttle * delta * 9.5;
    this.shipSpeed *= throttle === 0 ? 0.986 : 0.993;
    this.shipSpeed = THREE.MathUtils.clamp(this.shipSpeed, -4, 10.5);

    this.travelVector.set(Math.sin(this.shipHeading), 0, Math.cos(this.shipHeading));
    this.shipPosition.addScaledVector(this.travelVector, this.shipSpeed * delta);
    this.shipPosition.x = THREE.MathUtils.clamp(this.shipPosition.x, -WORLD_EDGE, WORLD_EDGE);
    this.shipPosition.z = THREE.MathUtils.clamp(this.shipPosition.z, -WORLD_EDGE, WORLD_EDGE);
  }

  private updateEnemies(delta: number, elapsed: number): void {
    for (const enemy of this.enemies) {
      if (!enemy.mesh.visible) {
        continue;
      }

      const distanceToPlayer = enemy.mesh.position.distanceTo(this.shipPosition);

      if (distanceToPlayer < 24) {
        const chaseDirection = this.shipPosition.clone().sub(enemy.mesh.position);
        chaseDirection.y = 0;
        chaseDirection.normalize();
        enemy.mesh.position.addScaledVector(chaseDirection, delta * (2.6 + enemy.speed * 3.5));
        enemy.mesh.position.y = ENEMY_SHIP_WATERLINE_Y + Math.sin(elapsed * 2 + enemy.angle) * 0.06;
        enemy.mesh.rotation.y = Math.atan2(chaseDirection.x, chaseDirection.z);
      } else {
        enemy.angle += enemy.speed * delta;
        this.setEnemyTransform(enemy, elapsed);
      }

      this.resolveEnemyNavigation(enemy);
      this.updateEnemyWake(enemy, elapsed);
    }
  }

  private setEnemyTransform(enemy: EnemyShip, elapsed: number): void {
    const x = enemy.center.x + Math.cos(enemy.angle + elapsed * 0.03) * enemy.orbitRadius;
    const z = enemy.center.z + Math.sin(enemy.angle) * enemy.orbitRadius * 0.72;
    enemy.mesh.position.set(x, ENEMY_SHIP_WATERLINE_Y + Math.sin(elapsed * 2 + enemy.angle) * 0.06, z);
    enemy.mesh.rotation.y = -enemy.angle + Math.PI * 0.5;
  }

  private resolvePlayerNavigation(): void {
    const hitWorld = this.clampToWorld(this.shipPosition, 4.6);
    const hitIsland = this.resolveAgainstObstacles(this.shipPosition, 4.8);

    if (hitWorld || hitIsland) {
      this.shipPosition.addScaledVector(this.travelVector, -0.45);
      this.shipHeading += 0.045;
      this.shipSpeed = THREE.MathUtils.clamp(this.shipSpeed * 0.08, -0.12, 0.36);
      if (Math.abs(this.shipSpeed) < 0.04) {
        this.shipSpeed = 0;
      }
    }
  }

  private resolveEnemyNavigation(enemy: EnemyShip): void {
    const hitWorld = this.clampToWorld(enemy.mesh.position, enemy.colliderRadius + 0.8);
    const hitIsland = this.resolveAgainstObstacles(enemy.mesh.position, enemy.colliderRadius + 0.9);

    if (hitWorld || hitIsland) {
      enemy.angle += hitWorld ? Math.PI * 0.18 : Math.PI * 0.1;
    }
  }

  private resolveAgainstObstacles(position: THREE.Vector3, radius: number): boolean {
    let collided = false;

    for (const obstacle of [...this.islands, ...this.rocks]) {
      const offset = position.clone().sub(obstacle.center);
      offset.y = 0;
      const minimumDistance = obstacle.radius + radius;
      const distance = offset.length();

      if (distance >= minimumDistance) {
        continue;
      }

      collided = true;
      if (distance < 0.001) {
        offset.set(1, 0, 0);
      } else {
        offset.normalize();
      }

      position.copy(obstacle.center).addScaledVector(offset, minimumDistance);
    }

    return collided;
  }

  private moveToOpenWater(position: THREE.Vector3, clearance: number): void {
    this.clampToWorld(position, clearance);

    for (let iteration = 0; iteration < 6; iteration += 1) {
      const collided = this.resolveAgainstObstacles(position, clearance);

      if (!collided) {
        break;
      }

      this.clampToWorld(position, clearance);
    }
  }

  private findObstaclePlacement(seed: THREE.Vector3, radius: number, gap: number): THREE.Vector3 {
    const position = seed.clone();

    for (let iteration = 0; iteration < 8; iteration += 1) {
      let moved = false;

      for (const obstacle of [...this.islands, ...this.rocks]) {
        const offset = position.clone().sub(obstacle.center);
        offset.y = 0;
        const minimumDistance = obstacle.radius + radius + gap;
        const distance = offset.length();

        if (distance >= minimumDistance) {
          continue;
        }

        moved = true;

        if (distance < 0.001) {
          offset.set(1, 0, 0);
        } else {
          offset.normalize();
        }

        position.copy(obstacle.center).addScaledVector(offset, minimumDistance);
      }

      this.clampToWorld(position, radius + 1.5);

      if (!moved) {
        break;
      }
    }

    return position;
  }

  private clampToWorld(position: THREE.Vector3, radius: number): boolean {
    const min = -WORLD_EDGE + radius;
    const max = WORLD_EDGE - radius;
    const nextX = THREE.MathUtils.clamp(position.x, min, max);
    const nextZ = THREE.MathUtils.clamp(position.z, min, max);
    const collided = nextX !== position.x || nextZ !== position.z;

    position.x = nextX;
    position.z = nextZ;
    return collided;
  }

  private resolveShipSeparation(encountersEnabled: boolean): void {
    if (!encountersEnabled) {
      for (const enemy of this.enemies) {
        this.separatePositions(this.shipPosition, 4.8, enemy.mesh.position, enemy.colliderRadius + 1.2, false, true);
      }
    }

    for (let index = 0; index < this.enemies.length; index += 1) {
      for (let otherIndex = index + 1; otherIndex < this.enemies.length; otherIndex += 1) {
        this.separatePositions(
          this.enemies[index].mesh.position,
          this.enemies[index].colliderRadius + 1.2,
          this.enemies[otherIndex].mesh.position,
          this.enemies[otherIndex].colliderRadius + 1.2,
          true,
          true
        );
      }
    }
  }

  private separatePositions(
    positionA: THREE.Vector3,
    radiusA: number,
    positionB: THREE.Vector3,
    radiusB: number,
    moveA: boolean,
    moveB: boolean
  ): void {
    const offset = positionB.clone().sub(positionA);
    offset.y = 0;
    const minimumDistance = radiusA + radiusB;
    const distance = offset.length();

    if (distance >= minimumDistance) {
      return;
    }

    if (distance < 0.001) {
      offset.set(1, 0, 0);
    } else {
      offset.normalize();
    }

    const overlap = minimumDistance - distance;

    if (moveA && moveB) {
      positionA.addScaledVector(offset, -overlap * 0.5);
      positionB.addScaledVector(offset, overlap * 0.5);
      return;
    }

    if (moveA) {
      positionA.addScaledVector(offset, -overlap);
    }

    if (moveB) {
      positionB.addScaledVector(offset, overlap);
    }
  }

  private checkCrewCollection(): void {
    for (const pickup of this.crewPickups) {
      if (!pickup.mesh.visible) {
        continue;
      }

      if (pickup.mesh.position.distanceTo(this.shipPosition) < pickup.colliderRadius + 2.3) {
        pickup.mesh.visible = false;
        this.store.recruitCrewMember(pickup.id, pickup.role);
      }
    }
  }

  private checkTreasureCollection(): void {
    for (const chest of this.treasureChests) {
      if (!chest.mesh.visible) {
        continue;
      }

      if (chest.mesh.position.distanceTo(this.shipPosition) < chest.colliderRadius + 2.1) {
        chest.mesh.visible = false;
        this.store.collectTreasureChest(chest.id);
      }
    }
  }

  private checkEnemyEncounters(): void {
    for (const enemy of this.enemies) {
      if (!enemy.mesh.visible) {
        continue;
      }

      if (enemy.mesh.position.distanceTo(this.shipPosition) < enemy.colliderRadius) {
        this.store.startBattle(enemy.id, enemy.name);
        return;
      }
    }
  }

  private updateShipTransform(): void {
    this.playerShipRoot.position.copy(this.shipPosition);
    this.playerShipRoot.position.y = 0.42 + Math.sin(this.clock.elapsedTime * 2.3) * 0.08;
    this.playerShipRoot.rotation.y = this.shipHeading;
    this.playerShipRoot.rotation.z = Math.sin(this.clock.elapsedTime * 2.2) * 0.035 + this.shipSpeed * 0.008;
    this.playerShipRoot.rotation.x = Math.sin(this.clock.elapsedTime * 1.8) * 0.02;
    this.captainRoot.position.set(0, 2.02, -0.08);
    this.captainRoot.rotation.y = Math.PI;
    this.captainRoot.rotation.z = Math.sin(this.clock.elapsedTime * 4.8) * 0.08 + this.shipSpeed * 0.004;
    this.captainRoot.rotation.x = Math.sin(this.clock.elapsedTime * 4.1) * 0.05;
  }

  private updateCamera(delta: number): void {
    const desiredPosition = this.shipPosition.clone().add(this.chaseOffset.clone().applyAxisAngle(this.upAxis, this.shipHeading));
    const easing = 1 - Math.pow(0.0001, delta);
    this.camera.position.lerp(desiredPosition, easing);

    const lookTarget = this.shipPosition
      .clone()
      .add(new THREE.Vector3(0, 1.8, 6.5).applyAxisAngle(this.upAxis, this.shipHeading));
    this.camera.lookAt(lookTarget);
  }

  private updateWake(elapsed: number): void {
    for (let index = 0; index < this.wakeRings.length; index += 1) {
      const ring = this.wakeRings[index];
      const offset = new THREE.Vector3(0, 0.04, -3.1 - index * 1.5).applyAxisAngle(this.upAxis, this.shipHeading);
      ring.position.copy(this.shipPosition).add(offset);
      ring.scale.setScalar(1 + ((elapsed * 0.9 + index * 0.35) % 1.3));
    }
  }

  private updateEnemyWake(enemy: EnemyShip, elapsed: number): void {
    for (let index = 0; index < enemy.wakeRings.length; index += 1) {
      const ring = enemy.wakeRings[index];
      const offset = new THREE.Vector3(0, 0.04, -2.8 - index * 1.25).applyAxisAngle(this.upAxis, enemy.mesh.rotation.y);
      ring.position.copy(enemy.mesh.position).add(offset);
      ring.scale.setScalar(0.9 + ((elapsed * 0.85 + index * 0.32) % 1.15));
    }
  }

  private syncStoreEntities(): void {
    const state = this.store.getState();
    const clearedEnemyIds = new Set(state.clearedEnemyIds);
    const recruitedCrewIds = new Set(state.recruitedCrewIds);
    const collectedTreasureIds = new Set(state.collectedTreasureIds);

    for (const enemy of this.enemies) {
      enemy.mesh.visible = !clearedEnemyIds.has(enemy.id);
      enemy.wake.visible = enemy.mesh.visible;
    }

    for (const crew of this.crewPickups) {
      crew.mesh.visible = !recruitedCrewIds.has(crew.id);
    }

    for (const chest of this.treasureChests) {
      chest.mesh.visible = !collectedTreasureIds.has(chest.id);
    }
  }

  private async loadPlayerShipAsset(level: number): Promise<THREE.Group | null> {
    const baseAsset = await this.loadPlayerShipAssetBase(level);

    if (!baseAsset) {
      return null;
    }

    const ship = clone(baseAsset) as THREE.Group;
    prepareImportedModel(
      ship,
      PLAYER_SHIP_LEVEL_LENGTHS[level] ?? PLAYER_SHIP_IMPORT_TUNING.targetLength,
      PLAYER_SHIP_IMPORT_TUNING.rotationY,
      PLAYER_SHIP_IMPORT_TUNING.waterlineLift
    );
    brightenImportedShipMaterials(ship);
    return ship;
  }

  private async loadPlayerShipAssetBase(level: number): Promise<THREE.Group | null> {
    const paths = PLAYER_SHIP_MODEL_PATHS[level] ?? [];

    for (const path of paths) {
      const asset = await this.loadModelCached(path);

      if (asset) {
        return asset;
      }
    }

    return null;
  }

  private async refreshEnemyShip(enemy: EnemyShip, variantIndex: number, sessionId: number): Promise<void> {
    const importedShip = await this.loadEnemyShipAsset(variantIndex);

    if (!importedShip || this.sessionId !== sessionId || !this.enemies.includes(enemy)) {
      return;
    }

    const previousPosition = enemy.mesh.position.clone();
    const previousRotation = enemy.mesh.rotation.clone();
    const wasVisible = enemy.mesh.visible;

    this.scene.remove(enemy.mesh);
    enemy.mesh = importedShip;
    enemy.mesh.position.copy(previousPosition);
    enemy.mesh.rotation.copy(previousRotation);
    enemy.mesh.visible = wasVisible;
    this.scene.add(enemy.mesh);
  }

  private async loadEnemyShipAsset(variantIndex: number): Promise<THREE.Group | null> {
    const path = ENEMY_SHIP_MODEL_PATHS[variantIndex % ENEMY_SHIP_MODEL_PATHS.length];
    const baseAsset = await this.loadModelCached(path);

    if (!baseAsset) {
      return null;
    }

    const ship = clone(baseAsset) as THREE.Group;
    prepareImportedModel(
      ship,
      ENEMY_SHIP_IMPORT_TUNING.targetLength,
      ENEMY_SHIP_ROTATIONS[path] ?? -Math.PI / 2,
      ENEMY_SHIP_IMPORT_TUNING.waterlineLift
    );
    brightenImportedShipMaterials(ship);

    const container = new THREE.Group();
    container.add(ship);
    return container;
  }

  private async refreshCrewPickup(pickup: CrewPickup, sessionId: number): Promise<void> {
    const importedPickup = await this.loadCrewPickupAsset(pickup.role);

    if (!importedPickup || this.sessionId !== sessionId || !this.crewPickups.includes(pickup)) {
      return;
    }

    const previousPosition = pickup.mesh.position.clone();
    const previousRotation = pickup.mesh.rotation.clone();
    const wasVisible = pickup.mesh.visible;

    this.scene.remove(pickup.mesh);
    pickup.mesh = importedPickup;
    pickup.mesh.position.copy(previousPosition);
    pickup.mesh.rotation.copy(previousRotation);
    pickup.mesh.visible = wasVisible;
    this.scene.add(pickup.mesh);
  }

  private async loadCrewPickupAsset(role: CrewRole): Promise<THREE.Group | null> {
    const path = CREW_PICKUP_MODEL_PATHS[role];

    if (!path) {
      return null;
    }

    const baseAsset = await this.loadModelCached(path);

    if (!baseAsset) {
      return null;
    }

    const tuning = CREW_PICKUP_IMPORT_TUNING[role];
    const pickup = clone(baseAsset) as THREE.Group;
    prepareImportedModel(pickup, tuning.targetLength, tuning.rotationY, tuning.waterlineLift);
    brightenImportedShipMaterials(pickup);

    const container = new THREE.Group();
    const float = new THREE.Mesh(
      new THREE.CylinderGeometry(1.05, 1.25, 0.3, 6),
      new THREE.MeshStandardMaterial({ color: 0x8d6236, roughness: 0.9 })
    );
    container.add(float);
    pickup.position.y += 0.34;
    container.add(pickup);
    return container;
  }

  private loadModelCached(path: string): Promise<THREE.Group | null> {
    const existing = this.modelAssetPromises.get(path);

    if (existing) {
      return existing;
    }

    const promise = this.gltfLoader
      .loadAsync(path)
      .then((gltf) => {
        const root = gltf.scene;
        root.traverse((object) => {
          if ("castShadow" in object) {
            object.castShadow = false;
          }

          if ("receiveShadow" in object) {
            object.receiveShadow = false;
          }
        });
        return root;
      })
      .catch((error) => {
        console.warn(`Failed to load ${path}, using fallback ship.`, error);
        return null;
      });

    this.modelAssetPromises.set(path, promise);
    return promise;
  }

  private async refreshCaptainFace(): Promise<void> {
    const textures = await this.loadCaptainFaceTextures();

    this.captainRoot.clear();
    this.captainRoot.add(createCaptainCrew(textures));
  }

  private loadCaptainFaceTextures(): Promise<Array<THREE.Texture | null>> {
    if (this.captainFacePromise) {
      return this.captainFacePromise;
    }

    this.captainFacePromise = Promise.all(
      CAPTAIN_FACE_PATHS.map((path) =>
        this.textureLoader
          .loadAsync(path)
          .then((texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.minFilter = THREE.LinearFilter;
            texture.magFilter = THREE.LinearFilter;
            return texture;
          })
          .catch((error) => {
            console.warn(`Failed to load ${path}, using fallback captain.`, error);
            return null;
          })
      )
    );

    return this.captainFacePromise;
  }
}

interface ShipVisualSpec {
  level: number;
  hullColor: number;
  trimColor: number;
  sailColor: number;
  flagColor: number;
  enemy: boolean;
}

function createShip(spec: ShipVisualSpec): THREE.Group {
  const ship = new THREE.Group();
  const deckLength = 5.8 + spec.level * 0.95;
  const deckWidth = 2.4 + spec.level * 0.35;
  const mastCount = spec.level >= 3 ? 2 : 1;
  const cannonCount = spec.level + 1;

  const hull = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth, 1, deckLength),
    new THREE.MeshStandardMaterial({ color: spec.hullColor, roughness: 0.72 })
  );
  hull.position.y = 0.45;
  ship.add(hull);

  const topDeck = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth * 0.82, 0.28, deckLength * 0.84),
    new THREE.MeshStandardMaterial({ color: spec.trimColor, roughness: 0.8 })
  );
  topDeck.position.y = 0.95;
  ship.add(topDeck);

  const bow = new THREE.Mesh(
    new THREE.CylinderGeometry(deckWidth * 0.38, deckWidth * 0.62, 1.2, 5),
    new THREE.MeshStandardMaterial({ color: spec.hullColor, roughness: 0.72 })
  );
  bow.rotation.x = Math.PI / 2;
  bow.rotation.z = Math.PI / 2;
  bow.position.set(0, 0.5, deckLength * 0.52);
  ship.add(bow);

  const stern = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth * 0.88, 1.15, 1.15),
    new THREE.MeshStandardMaterial({ color: spec.hullColor, roughness: 0.72 })
  );
  stern.position.set(0, 0.86, -deckLength * 0.46);
  ship.add(stern);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth * 0.5, 0.8, 1.5 + spec.level * 0.2),
    new THREE.MeshStandardMaterial({ color: 0x614124, roughness: 0.78 })
  );
  cabin.position.set(0, 1.38, -deckLength * 0.18);
  ship.add(cabin);

  const railMaterial = new THREE.MeshStandardMaterial({ color: 0x3a2415, roughness: 0.84 });
  const leftRail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.35, deckLength * 0.82), railMaterial);
  leftRail.position.set(-deckWidth * 0.48, 1.12, 0);
  ship.add(leftRail);

  const rightRail = leftRail.clone();
  rightRail.position.x *= -1;
  ship.add(rightRail);

  for (let index = 0; index < cannonCount; index += 1) {
    const z = -deckLength * 0.24 + index * (deckLength * 0.18);
    const cannonLeft = createCannon(spec.enemy ? 0x392028 : 0x263443, spec.trimColor);
    cannonLeft.position.set(-deckWidth * 0.45, 0.86, z);
    cannonLeft.rotation.y = Math.PI / 2;
    ship.add(cannonLeft);

    const cannonRight = cannonLeft.clone();
    cannonRight.position.x *= -1;
    cannonRight.rotation.y = -Math.PI / 2;
    ship.add(cannonRight);
  }

  for (let mastIndex = 0; mastIndex < mastCount; mastIndex += 1) {
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.12, 4.2 + spec.level * 0.3, 8),
      new THREE.MeshStandardMaterial({ color: 0x57381f, roughness: 0.82 })
    );
    mast.position.set(0, 2.8, mastCount === 1 ? 0.2 : mastIndex === 0 ? 0.9 : -1.3);
    ship.add(mast);

    const sail = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 2.4 + mastIndex * 0.2, 2.1),
      new THREE.MeshStandardMaterial({ color: spec.sailColor, roughness: 1 })
    );
    sail.position.set(0.08, 2.7, mast.position.z - 0.1);
    ship.add(sail);

    const yard = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 2.8, 6),
      new THREE.MeshStandardMaterial({ color: 0x6b4725, roughness: 0.86 })
    );
    yard.rotation.x = Math.PI / 2;
    yard.position.set(0, 3.2, mast.position.z - 0.1);
    ship.add(yard);
  }

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.42, 1.05),
    new THREE.MeshStandardMaterial({ color: spec.flagColor, roughness: 0.9 })
  );
  flag.position.set(deckWidth * 0.08, 4.65 + spec.level * 0.18, -deckLength * 0.08);
  ship.add(flag);

  const keel = new THREE.Mesh(
    new THREE.BoxGeometry(deckWidth * 0.34, 0.35, deckLength * 0.88),
    new THREE.MeshStandardMaterial({ color: 0x4a2d18, roughness: 0.78 })
  );
  keel.position.set(0, -0.05, 0);
  ship.add(keel);

  return ship;
}

function createCannon(barrelColor: number, wheelColor: number): THREE.Group {
  const cannon = new THREE.Group();

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.12, 0.14, 0.75, 8),
    new THREE.MeshStandardMaterial({ color: barrelColor, roughness: 0.55, metalness: 0.2 })
  );
  barrel.rotation.z = Math.PI / 2;
  cannon.add(barrel);

  const wheel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 0.06, 10),
    new THREE.MeshStandardMaterial({ color: wheelColor, roughness: 0.8 })
  );
  wheel.rotation.x = Math.PI / 2;
  wheel.position.set(0, -0.12, 0.12);
  cannon.add(wheel);

  const secondWheel = wheel.clone();
  secondWheel.position.z *= -1;
  cannon.add(secondWheel);

  return cannon;
}

function createCrewPickup(role: CrewRole, index: number): THREE.Group {
  const definition = getCrewRoleDefinition(role);
  const pickup = new THREE.Group();

  const float = new THREE.Mesh(
    new THREE.CylinderGeometry(1.05, 1.25, 0.3, 6),
    new THREE.MeshStandardMaterial({ color: 0x8d6236, roughness: 0.9 })
  );
  pickup.add(float);

  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.75, 4, 8),
    new THREE.MeshStandardMaterial({ color: index % 2 === 0 ? 0xe7cfaa : 0xd8ae7d, roughness: 0.95 })
  );
  body.position.y = 0.88;
  pickup.add(body);

  const hat = new THREE.Mesh(
    new THREE.ConeGeometry(0.34, 0.42, 4),
    new THREE.MeshStandardMaterial({ color: 0x1a2731, roughness: 0.82 })
  );
  hat.position.y = 1.52;
  hat.rotation.y = Math.PI / 4;
  pickup.add(hat);

  const roleBadge = createRoleBadge(role, definition.accent);
  roleBadge.position.y = 1.02;
  pickup.add(roleBadge);

  return pickup;
}

function createRoleBadge(role: CrewRole, accent: string): THREE.Object3D {
  const color = new THREE.Color(accent);

  switch (role) {
    case "gunner": {
      const gunner = new THREE.Group();
      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.12, 0.6, 8),
        new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 })
      );
      barrel.rotation.z = Math.PI / 2;
      gunner.add(barrel);
      const wheel = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 12),
        new THREE.MeshStandardMaterial({ color: 0x3a2415, roughness: 0.8 })
      );
      wheel.position.set(-0.18, -0.12, 0);
      gunner.add(wheel);
      return gunner;
    }
    case "swordsman": {
      const sword = new THREE.Group();
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.7, 0.12),
        new THREE.MeshStandardMaterial({ color, roughness: 0.3, metalness: 0.55 })
      );
      blade.rotation.z = Math.PI / 4;
      sword.add(blade);
      const hilt = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.08, 0.14),
        new THREE.MeshStandardMaterial({ color: 0x4a2d18, roughness: 0.8 })
      );
      hilt.position.set(-0.18, -0.22, 0);
      hilt.rotation.z = Math.PI / 4;
      sword.add(hilt);
      return sword;
    }
    case "deckhand":
    default: {
      const deckhand = new THREE.Group();
      const bucket = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.16, 0.22, 8),
        new THREE.MeshStandardMaterial({ color, roughness: 0.72 })
      );
      bucket.position.set(0.08, -0.08, 0);
      deckhand.add(bucket);
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.06, 0.62, 0.06),
        new THREE.MeshStandardMaterial({ color: 0x5a3b1e, roughness: 0.82 })
      );
      handle.position.set(-0.1, 0.12, 0);
      handle.rotation.z = -0.28;
      deckhand.add(handle);
      return deckhand;
    }
  }
}

function createIsland(): THREE.Group {
  const island = new THREE.Group();

  const sand = new THREE.Mesh(
    new THREE.CylinderGeometry(5.8, 7.4, 1.3, 16),
    new THREE.MeshStandardMaterial({ color: 0xc9a55e, roughness: 1 })
  );
  island.add(sand);

  const grass = new THREE.Mesh(
    new THREE.SphereGeometry(5.6, 18, 18),
    new THREE.MeshStandardMaterial({ color: 0x4d9460, roughness: 1 })
  );
  grass.scale.y = 0.32;
  grass.position.y = 0.76;
  island.add(grass);

  const palmTrunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 2.7, 8),
    new THREE.MeshStandardMaterial({ color: 0x6a4526, roughness: 0.88 })
  );
  palmTrunk.position.set(0.8, 1.6, -0.3);
  palmTrunk.rotation.z = -0.3;
  island.add(palmTrunk);

  const leafMaterial = new THREE.MeshStandardMaterial({ color: 0x2d8d5a, roughness: 0.9 });
  for (let index = 0; index < 5; index += 1) {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.4, 0.42), leafMaterial);
    leaf.position.set(1.15, 2.95, -0.28);
    leaf.rotation.z = -0.6 + index * 0.3;
    leaf.rotation.x = index % 2 === 0 ? 0.35 : -0.35;
    island.add(leaf);
  }

  return island;
}

function createRock(): THREE.Group {
  const rock = new THREE.Group();
  const material = new THREE.MeshStandardMaterial({ color: 0x66707b, roughness: 0.96 });

  const base = new THREE.Mesh(new THREE.DodecahedronGeometry(2.6, 0), material);
  base.scale.set(1.3, 0.7, 1);
  rock.add(base);

  const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), material);
  cap.position.set(0.8, 1.1, -0.4);
  cap.scale.set(0.9, 0.65, 0.85);
  rock.add(cap);

  return rock;
}

function createTreasureChest(index: number): THREE.Group {
  const chest = new THREE.Group();

  const float = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.1, 0.24, 6),
    new THREE.MeshStandardMaterial({ color: 0xae8655, roughness: 0.9 })
  );
  chest.add(float);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(1.05, 0.52, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x6f4624, roughness: 0.88 })
  );
  base.position.y = 0.36;
  chest.add(base);

  const lid = new THREE.Mesh(
    new THREE.CylinderGeometry(0.39, 0.39, 1.02, 12, 1, false, 0, Math.PI),
    new THREE.MeshStandardMaterial({ color: 0x8e5a2e, roughness: 0.84 })
  );
  lid.rotation.z = Math.PI / 2;
  lid.position.set(0, 0.68, 0);
  chest.add(lid);

  const trimMaterial = new THREE.MeshStandardMaterial({ color: 0xd6bb62, roughness: 0.46, metalness: 0.42 });
  const latch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.08), trimMaterial);
  latch.position.set(0, 0.48, 0.39);
  chest.add(latch);

  const sideBand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.76), trimMaterial);
  sideBand.position.set(index % 2 === 0 ? -0.34 : 0.34, 0.42, 0);
  chest.add(sideBand);

  return chest;
}

function createWakeGroup(): { wake: THREE.Group; rings: THREE.Mesh[] } {
  const wake = new THREE.Group();
  const rings: THREE.Mesh[] = [];
  const wakeMaterial = new THREE.MeshBasicMaterial({
    color: 0xd8f3ff,
    transparent: true,
    opacity: 0.22
  });

  for (let index = 0; index < 2; index += 1) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.96, 28), wakeMaterial);
    ring.rotation.x = -Math.PI / 2;
    wake.add(ring);
    rings.push(ring);
  }

  return { wake, rings };
}

function createCaptainCrew(faceTextures: Array<THREE.Texture | null>): THREE.Group {
  const crew = new THREE.Group();
  const availableTextures = faceTextures.filter((texture): texture is THREE.Texture => texture !== null);
  const slots =
    availableTextures.length > 1
      ? [
          { x: -0.72, z: 0.34, size: 1.02 },
          { x: 0.72, z: 0.34, size: 1.02 }
        ]
      : [{ x: 0, z: 0.12, size: 0.86 }];

  slots.forEach((slot, index) => {
    crew.add(createCaptainCrewmate(availableTextures[index] ?? null, slot.x, slot.z, slot.size));
  });

  return crew;
}

function createCaptainCrewmate(
  faceTexture: THREE.Texture | null,
  xOffset: number,
  zOffset: number,
  faceHeight: number
): THREE.Group {
  const captain = new THREE.Group();
  captain.position.set(xOffset, 0.14, zOffset);

  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.22, 0.54, 12),
    new THREE.MeshStandardMaterial({ color: 0x21364c, roughness: 0.84 })
  );
  body.position.y = 0.28;
  captain.add(body);

  const coat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.21, 0.34, 10),
    new THREE.MeshStandardMaterial({ color: 0xa3342a, roughness: 0.82 })
  );
  coat.position.y = 0.36;
  captain.add(coat);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.16, 0.05, 14),
    new THREE.MeshStandardMaterial({ color: 0x1d1416, roughness: 0.92 })
  );
  collar.position.y = 0.64;
  captain.add(collar);

  if (faceTexture) {
    const faceAspect = getCaptainFaceAspect(faceTexture);
    const face = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: faceTexture,
        transparent: true,
        depthTest: false,
        depthWrite: false
      })
    );
    face.scale.set(faceHeight * faceAspect, faceHeight, 1);
    face.position.set(0, 0.9, 0.26);
    face.renderOrder = 10;
    captain.add(face);
  }

  return captain;
}

function getCaptainFaceAspect(faceTexture: THREE.Texture): number {
  const image = faceTexture.image as { width?: number; height?: number } | undefined;

  if (!image?.width || !image?.height) {
    return 0.82;
  }

  return THREE.MathUtils.clamp(image.width / image.height, 0.58, 0.9);
}

function prepareImportedModel(model: THREE.Group, targetLength: number, rotationY = 0, waterlineLift = 0): void {
  model.rotation.y = rotationY;
  const bounds = new THREE.Box3().setFromObject(model);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const maxDimension = Math.max(size.x, size.y, size.z);

  if (maxDimension <= 0) {
    return;
  }

  const scale = targetLength / maxDimension;
  model.scale.setScalar(scale);

  const scaledCenter = center.multiplyScalar(scale);
  model.position.set(-scaledCenter.x, -bounds.min.y * scale + waterlineLift, -scaledCenter.z);
}

function brightenImportedShipMaterials(model: THREE.Group): void {
  model.traverse((object) => {
    if (!("material" in object) || !object.material) {
      return;
    }

    const materials = Array.isArray(object.material) ? object.material : [object.material];

    for (const sourceMaterial of materials) {
      if (!(sourceMaterial instanceof THREE.MeshStandardMaterial)) {
        continue;
      }

      const material = sourceMaterial.clone();
      material.color.multiplyScalar(1.12);
      material.roughness = Math.max(0.28, material.roughness * 0.92);
      material.emissive = material.color.clone().multiplyScalar(0.035);
      material.emissiveIntensity = 0.55;
      material.needsUpdate = true;
      object.material = Array.isArray(object.material)
        ? materials.map((entry) => (entry === sourceMaterial ? material : entry))
        : material;
    }
  });
}
