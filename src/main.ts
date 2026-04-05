import "./style.css";
import { GameStore } from "./game/gameState";
import { InputController } from "./game/inputController";
import { SailingGameApp } from "./game/render/SailingGameApp";
import { createUI } from "./game/ui";

const app = document.querySelector<HTMLDivElement>("#app");

if (!app) {
  throw new Error("App root not found.");
}

const store = new GameStore();
const input = new InputController();
const ui = createUI(app, store, input);
const game = new SailingGameApp(ui.gameHost, store, input);
game.start();

window.addEventListener("beforeunload", () => {
  game.dispose();
});
