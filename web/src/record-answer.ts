import { translate } from "./i18n.ts";
import { closeVoiceContext, playMicCue } from "./mic-cue.ts";

export class SpeechDetector {
  private voiced = 0;
  private quiet = 0;

  push(frame: Float32Array) {
    let power = 0;
    for (const sample of frame) power += sample * sample;
    if (power / frame.length >= 0.000064) {
      this.voiced++;
      this.quiet = 0;
    } else {
      this.quiet++;
    }
    return this.hasSpeech && this.quiet >= 40;
  }

  get hasSpeech() {
    return this.voiced >= 3;
  }
}

async function encodeSpeech(frames: Float32Array[], sampleRate: number) {
  const frameSize = frames[0]!.length;
  const length = frames.length * frameSize;
  const outputLength = Math.min(
    15 * 16000,
    Math.round((length * 16000) / sampleRate),
  );
  const output = new OfflineAudioContext(1, outputLength, 16000);
  const buffer = output.createBuffer(1, length, sampleRate);
  const channel = buffer.getChannelData(0);
  frames.forEach((frame, i) => channel.set(frame, i * frameSize));
  const source = output.createBufferSource();
  source.buffer = buffer;
  source.connect(output.destination);
  source.start();
  const samples = (await output.startRendering()).getChannelData(0);
  const pcm = new DataView(new ArrayBuffer(samples.length * 2));
  samples.forEach((value, i) =>
    pcm.setInt16(
      i * 2,
      Math.round(Math.max(-1, Math.min(1, value)) * 32767),
      true,
    ),
  );
  return new Blob([pcm.buffer], { type: "application/octet-stream" });
}

const captureModules = new WeakMap<AudioContext, Promise<void>>();

function loadCapture(context: AudioContext) {
  const existing = captureModules.get(context);
  if (existing) return existing;
  const pending = context.audioWorklet.addModule("/voice-capture.js");
  captureModules.set(context, pending);
  void pending.catch(() => captureModules.delete(context));
  return pending;
}

export async function recordAnswer(
  signal: AbortSignal,
  onReady: (finish: () => void) => void,
  sessionContext?: AudioContext,
) {
  signal.throwIfAborted();
  const context = sessionContext ?? new AudioContext();
  let stream: MediaStream | undefined;
  let source: MediaStreamAudioSourceNode | undefined;
  let capture: AudioWorkletNode | undefined;
  let timer: number | undefined;
  let released = false;
  let listening = false;
  let ignoreEchoFrames = 0;
  const release = () => {
    if (released) return;
    released = true;
    window.clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    source?.disconnect();
    capture?.port.postMessage("stop");
    capture?.port.close();
    capture?.disconnect();
    if (listening) playMicCue(context, false);
    if (!sessionContext) closeVoiceContext(context);
  };
  signal.addEventListener("abort", release, { once: true });
  const frames: Float32Array[] = [];
  const detector = new SpeechDetector();
  try {
    const setup = Promise.all([
      context.resume(),
      loadCapture(context),
      navigator.mediaDevices
        .getUserMedia({
          audio: {
            channelCount: 1,
            noiseSuppression: true,
            echoCancellation: true,
          },
        })
        .then((device) => {
          if (released) device.getTracks().forEach((track) => track.stop());
          else stream = device;
          return device;
        }),
    ]);
    // Some mobile browsers suspend audio until a fresh user gesture.
    // Never leave a microphone open if audio startup stalls.
    const [, , microphone] = await Promise.race([
      setup,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error("Audio setup timed out")), 15000);
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      }),
    ]);
    window.clearTimeout(timer);
    signal.throwIfAborted();
    source = context.createMediaStreamSource(microphone);
    const node = new AudioWorkletNode(context, "voice-capture");
    capture = node;
    await new Promise<void>((resolve, reject) => {
      const finish = () => resolve();
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
      node.onprocessorerror = () => reject(new Error("Audio processor failed"));
      microphone.getAudioTracks()[0]!.onended = () =>
        reject(new Error("Microphone disconnected"));
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
        if (released) return;
        if (!listening) {
          // Wait for real input, including when permission or device setup is slow.
          listening = true;
          if (playMicCue(context, true)) ignoreEchoFrames = 9;
          onReady(finish);
        }
        // Keep the first syllable in the audio. Ignore only detection during the
        // opening cue and its short echo (9 x 20 ms).
        frames.push(data);
        if (ignoreEchoFrames > 0) ignoreEchoFrames--;
        else if (detector.push(data) || frames.length >= 750) finish();
      };
      source!.connect(node);
      node.connect(context.destination);
      timer = window.setTimeout(finish, 15000);
    });
  } finally {
    signal.removeEventListener("abort", release);
    release();
  }
  signal.throwIfAborted();
  if (!detector.hasSpeech || frames.length < 5)
    throw new Error(translate("Sesini anlayamadım. Tekrar dene."));
  return encodeSpeech(frames, context.sampleRate);
}
