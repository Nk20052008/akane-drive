import './styles/main.css';
import { AkaneDriveEngine } from './game/engine';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui-root');

if (canvas && uiRoot) {
  new AkaneDriveEngine(canvas, uiRoot);
}
