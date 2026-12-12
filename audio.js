// Keep the real-time mixer off the rendering thread. Everything stays on this
// origin, including the worklet module. Audio starts inside a user gesture.
const moduleURL = new URL('./tide-worklet.js', import.meta.url);
const blocked = '瀏覽器未能啟動聲音，請確認網站有播放音訊的權限，再按一次播放。';
const interrupted = '聲音已中斷，請暫停後重新播放。';
const unit = value => Math.max(0, Math.min(100, Number(value) || 0)) / 100;

export function createAudio(onError = () => {}) {
  let context, loading, node, playing = false, disposed = false;
  let perspective = -1;
  let speed = .62;
  let audible = false, changed = true, suspending = false;
  const gains = new Float32Array(8), silence = new Float32Array(8);

  function close() {
    if (node) {
      node.onprocessorerror = null;
      node.port.close();
      node.disconnect();
    }
    if (context && context.state !== 'closed') context.close().catch(() => {});
    context = node = loading = null;
    audible = suspending = false;
    changed = true;
  }

  function push() {
    if (!node) return;
    const next = playing && gains.some(g => g > 0);
    if (!changed && audible === next) return;
    changed = false;
    if (next && !audible && (suspending || context.state !== 'running')) {
      const ctx = context;
      ctx.resume().catch(() => { if (context === ctx && audible) onError(blocked); });
    }
    audible = next;
    node.port.postMessage(next ? gains : silence);
  }

  async function prepare(ctx) {
    await ctx.audioWorklet.addModule(moduleURL.href);
    if (ctx !== context) return;
    node = new AudioWorkletNode(ctx, 'night-tide', {
      numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2]
    });
    node.port.postMessage(perspective);
    node.port.postMessage({speed});
    node.onprocessorerror = () => {
      if (ctx !== context) return;
      close();
      onError(interrupted);
    };
    // Only suspend once the audio thread has finished the fade, even if the
    // browser throttles background timers. A rapid restart cancels the pause.
    node.port.onmessage = async ({data}) => {
      if (data !== 'idle' || ctx !== context || audible || suspending) return;
      suspending = true;
      try {
        await ctx.suspend();
        if (ctx === context && audible) await ctx.resume();
      } catch {
        if (ctx === context && audible) onError(interrupted);
      } finally {
        if (ctx === context) suspending = false;
      }
    };
    node.connect(ctx.destination);
  }

  return {
    setSpeed(value) {
      const next = value > 0 ? Math.min(1.5,Math.max(.3,value)) : .62;
      if (speed === next) return;
      speed = next;
      node?.port.postMessage({speed});
    },
    setPerspective(view) {
      const next = Number.isInteger(view) && view >= 0 && view < 5 ? view : -1;
      if (perspective === next) return;
      perspective = next;
      // A camera change never starts playback or wakes a suspended context.
      node?.port.postMessage(perspective);
    },
    async play() {
      if (disposed) return;
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!isSecureContext || !Audio || !window.AudioWorkletNode) {
        throw new Error('請以支援 Web Audio 的瀏覽器，從 HTTPS 網址或 localhost 開啟，才能播放聲音。');
      }
      playing = true;
      let ctx = context, timeout;
      try {
        if (!context) {
          try { context = new Audio({sampleRate: 48000, latencyHint: 'playback'}); }
          catch { context = new Audio(); }
        }
        ctx = context;
        // Never await a network round trip before asking the browser to resume.
        const resume = ctx.resume();
        if (!loading) loading = prepare(ctx);
        // A denied autoplay request can remain pending instead of rejecting.
        // Release its context so a later explicit tap can retry cleanly.
        await Promise.race([
          Promise.all([resume, loading]),
          new Promise((_, reject) => {
            timeout = setTimeout(() => reject(new Error('Audio startup timeout')), 12000);
          })
        ]);
        if (ctx !== context) return;
        changed = true;
        push();
      } catch (error) {
        if (disposed || ctx !== context) return;
        playing = false;
        close();
        throw new Error(blocked, {cause: error});
      } finally {
        clearTimeout(timeout);
      }
    },
    pause() {
      playing = false;
      push();
    },
    mix(master, layers, muted) {
      const volume = muted ? 0 : unit(master);
      for (let i = 0; i < 8; i++) {
        const value = Math.fround(volume * unit(layers?.[i]));
        if (value !== gains[i]) changed = true;
        gains[i] = value;
      }
      push();
    },
    dispose() {
      disposed = true;
      playing = false;
      close();
    }
  };
}
