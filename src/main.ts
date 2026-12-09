import Phaser from 'phaser';

class BlankScene extends Phaser.Scene {
  constructor() {
    super('blank');
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: '#000000',
  scene: [BlankScene],
});
