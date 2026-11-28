export const chromiumTestArgs = ['--mute-audio'];
if (process.platform === 'darwin') chromiumTestArgs.push('--use-angle=metal');

// WebKit has no Chromium-style mute switch. Install before loading the game.
export function muteWebKitPlayback() {
  const connect = AudioNode.prototype.connect;
  const outputs = new WeakMap();
  AudioNode.prototype.connect = function (target, ...ports) {
    if (!(target instanceof AudioDestinationNode)) return connect.call(this, target, ...ports);
    let silent = outputs.get(target);
    if (!silent) {
      silent = target.context.createGain();
      silent.gain.value = 0;
      connect.call(silent, target);
      outputs.set(target, silent);
    }
    connect.call(this, silent, ...ports);
    return target;
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    this.muted = true;
    return play.call(this);
  };
}
