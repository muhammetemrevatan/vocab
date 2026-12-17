// The two notes are deliberately short. They are routed only to the speakers.
const ringing = new WeakMap<AudioContext, AudioBufferSourceNode>();

export function microphoneTone(start: boolean, rate: number) {
  const [firstHz, secondHz] = start ? [740, 1109] as const : [1109, 740] as const;
  const samples = new Float32Array(Math.round(rate * 0.13));
  for (let i = 0; i < samples.length; i++) {
    const t = i / rate;
    const second = t >= 0.055;
    const local = second ? t - 0.055 : t;
    const duration = second ? 0.075 : 0.055;
    const frequency = second ? secondHz : firstHz;
    // Soft attack and release avoid clicks even on a phone speaker.
    const envelope = Math.min(1, local / 0.005, (duration - local) / 0.025);
    samples[i] = 0.105 * envelope * Math.sin(2 * Math.PI * frequency * local);
  }
  return samples;
}

export function playMicCue(context: AudioContext, start: boolean): boolean {
  try {
    if (context.state !== "running") return false;
    const samples = microphoneTone(start, context.sampleRate);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    const player = context.createBufferSource();
    player.buffer = buffer;
    player.connect(context.destination);
    player.onended = () => {
      player.disconnect();
      if (ringing.get(context) === player) ringing.delete(context);
    };
    ringing.get(context)?.stop();
    player.start();
    ringing.set(context, player);
    return true;
  } catch {
    // A missing or unavailable output must not prevent dictation.
    return false;
  }
}

export function closeVoiceContext(context: AudioContext) {
  const close = () => {
    if (context.state !== "closed") void context.close().catch(() => {});
  };
  // The input is released synchronously. Allow only the output tone to finish.
  if (ringing.has(context)) window.setTimeout(close, 320);
  else close();
}
