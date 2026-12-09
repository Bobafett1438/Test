import Phaser from 'phaser';
import { GameScene } from './render/GameScene';
import './ui/hud.css';

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  backgroundColor: '#14210f',
  scene: [GameScene],
  render: { antialias: true, roundPixels: false },
  input: { mouse: { preventDefaultWheel: true } },
});
