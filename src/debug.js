import { createInspector, folder } from "./lib/inspector.js";

export function setupDebug(scene) {
  createInspector(scene);
  setupTiempoFolder(scene);
  setupSobelFolder(scene);
  setupRisographFolder(scene);
}

function setupTiempoFolder(scene) {
  const panel = folder(scene, "Tiempo");
  panel.add(scene.fuerza, "deriva", 0, 0.12, 0.001).name("deriva");
  panel.add(scene.fuerza, "empuje", 0, 0.002, 0.00001).name("empuje");
  panel.add(scene.fuerza, "friccion", 0, 4, 0.01).name("friccion");
  panel.add(scene.fuerza, "tope", 0.1, 2, 0.01).name("tope");
  panel.add(scene.tiempo, "hora", -2, 4, 0.001).name("hora").listen();
  panel.add(scene.tiempo, "velocidad", -2, 2, 0.001).name("velocidad").listen();
}

function setupSobelFolder(scene) {
  const panel = folder(scene, "Sobel");
  panel.add(scene.sobel.low, "value", 0, 1, 0.001).name("low");
  panel.add(scene.sobel.high, "value", 0, 1, 0.001).name("high");
}

function setupRisographFolder(scene) {
  const panel = folder(scene, "Risografía");
  panel.add(scene.risograph.strength, "value", 0, 1, 0.01).name("strength");
  panel.add(scene.risograph.amount, "value", 0, 1.6, 0.001).name("amount");
  panel.add(scene.risograph.noiseScale, "value", 0.1, 8, 0.01).name("noiseScale");
}
