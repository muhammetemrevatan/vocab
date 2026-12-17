"""Local paired test. Run from android/ with the same 16 kHz mono PCM fixtures."""
from pathlib import Path
import csv
import unicodedata
import numpy as np
import av


def decode_audio(path, sampling_rate):
    resampler = av.AudioResampler(format="flt", layout="mono", rate=sampling_rate)
    with av.open(path) as stream:
        frames = [chunk.to_ndarray().ravel() for frame in stream.decode(audio=0)
                  for chunk in resampler.resample(frame)]
        return np.concatenate(frames)

noises = {'car': 'Alfa_Romeo_8C_Spider.ogg', 'motorbike': 'Motorbike_1.ogg',
          'construction': 'Jackhammer-japan-july2013.ogv'}
rate = 16000


def rms(x):
    return np.sqrt(np.mean(x**2))


def prepare():
    out.mkdir(exist_ok=True)
    rng = np.random.default_rng(42)
    tracks = {k: decode_audio(str(root / name), sampling_rate=rate)
              for k, name in noises.items()}
    print({k: len(x)/rate for k, x in tracks.items()})
    rows = []

    def write(x, word, lang, source, snr):
        key = f'{len(rows):04d}'
        rows.append([key, word, lang, source, snr])
        x = x / max(1, np.max(np.abs(x)) / .95)
        np.rint(x * 32767).astype('<i2').tofile(out / (key + '.pcm'))

    def excerpt(x, n):
        start = rng.integers(0, max(1, len(x) - n + 1))
        return np.resize(x[start:], n)

    for f in sorted(Path('app/build/speech-fixtures').glob('*.pcm')):
        s = np.fromfile(f, dtype='<i2') / 32768.
        tr = f.stem.startswith('tr-')
        word, lang = f.stem.removeprefix('tr-'), 'tr' if tr else 'en'
        ix = np.flatnonzero(np.abs(s) > .003 * np.max(np.abs(s)))
        s = s[ix[0]:ix[-1]+1]
        s *= .05 / rms(s)
        speech = np.pad(s, (rate, 2*rate - len(s) % 320))
        write(speech, word, lang, 'clean', '-')
        for source, track in tracks.items():
            noise = excerpt(track, len(speech))
            noise = noise * (.05 / rms(noise[rate:rate+len(s)]))
            for db in (0, 10):
                write(speech + noise * 10**(-db/20), word, lang, source, db)
    for source, track in tracks.items():
        for i in range(10):
            x = excerpt(track, 3*rate)
            write(x * (.05 / rms(x)), '', '-', source, 'noise')
    with (out / 'index.tsv').open('w', encoding='utf8', newline='') as f:
        csv.writer(f, delimiter='\t').writerows(rows)


def normalize(s):
    return ''.join(c for c in unicodedata.normalize("NFC", s).casefold() if c.isalnum())


def score(vad):
    from faster_whisper import WhisperModel
    model = WhisperModel(str(root / 'tiny'), device='cpu', compute_type='int8', cpu_threads=4)
    target = 'vad.tsv' if vad else 'scores.tsv'
    with (out / 'capture.tsv').open(encoding='utf8') as f, (out / target).open(
            'w', encoding='utf8', newline='') as dest:
        writer = csv.writer(dest, delimiter='\t')
        for row in csv.reader(f, delimiter='\t'):
            key, word, lang, source, db, mode, samples, size, elapsed = row
            transcription = ''
            if word and int(size):
                pcm = np.fromfile(out / f'{key}-{mode}.pcm', dtype='<i2').astype(np.float32) / 32768
                segments, _ = model.transcribe(pcm, language=lang, beam_size=1,
                    condition_on_previous_text=False, temperature=0, vad_filter=vad,
                    without_timestamps=True, max_new_tokens=12)
                transcription = ''.join(s.text for s in segments).strip()
            writer.writerow(row + [transcription, int(bool(word) and normalize(word) == normalize(transcription))])
            dest.flush()


def signal_quality():
    # Offline reference for the streaming Kotlin implementation, before trimming and gain.
    import onnxruntime as ort
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 1
    opts.inter_op_num_threads = 1
    session = ort.InferenceSession('app/src/main/assets/gtcrn.onnx', opts)
    window = np.sin(np.pi * np.arange(512) / 512)

    def denoise(samples):
        x = np.pad(samples, (256, 512))
        result = np.zeros_like(x)
        state = [np.zeros(i.shape, np.float32) for i in session.get_inputs()[1:]]
        for i in range(0, len(samples)+256, 256):
            z = np.fft.rfft(x[i:i+512] * window)
            a = np.stack([z.real, z.imag], axis=-1).astype(np.float32).reshape((1, 257, 1, 2))
            y, *state = session.run(None, {k.name: v for k, v in zip(session.get_inputs(), [a, *state])})
            result[i:i+512] += window * np.fft.irfft(y[0, :, 0, 0] + 1j*y[0, :, 0, 1])
        return result[256:256+len(samples)]

    def si_sdr(x, ref):
        ref = ref - ref.mean()
        x = x - x.mean()
        target = ref * np.sum(x*ref) / np.sum(ref**2)
        return 10 * np.log10(np.sum(target**2) / np.sum((x-target)**2))

    with (out / 'index.tsv').open(encoding='utf8') as f, (out / 'signal.tsv').open(
            'w', encoding='utf8', newline='') as dest:
        writer = csv.writer(dest, delimiter='\t')
        for key, word, lang, source, db in csv.reader(f, delimiter='\t'):
            x = np.fromfile(out / (key+'.pcm'), dtype='<i2') / 32768.
            if source == 'clean':
                ref = x
            elif word:
                writer.writerow([key, lang, source, db, si_sdr(x, ref), si_sdr(denoise(x), ref)])


def gate():
    from faster_whisper.vad import get_speech_timestamps
    with (out / 'capture.tsv').open(encoding='utf8') as f, (out / 'gate.tsv').open(
            'w', encoding='utf8', newline='') as dest:
        writer = csv.writer(dest, delimiter='\t')
        for row in csv.reader(f, delimiter='\t'):
            key, word, lang, source, db, mode, samples, size, elapsed = row
            if not word:
                pcm = np.fromfile(out / f'{key}-{mode}.pcm', dtype='<i2').astype(np.float32) / 32768
                writer.writerow([key, source, mode, int(bool(len(pcm) and get_speech_timestamps(pcm)))])


def report():
    def read(name):
        with (out / (name + '.tsv')).open(encoding='utf8') as f:
            return list(csv.reader(f, delimiter='\t'))

    index = read('index')
    expected = [row + [mode] for row in index for mode in ('standard', 'gtcrn')]
    signal = read('signal')
    for test in ('score', 'vad'):
        rows = read('scores' if test == 'score' else 'vad')
        if [row[:6] for row in rows] != expected:
            raise ValueError(f'Incomplete or stale {test} results')
        print(test, 'group / clips / captured / exact transcript (standard, gtcrn)')
        for group in ('noisy', *noises, 'clean', 'en', 'tr', '0', '10', 'noise'):
            subset = [r for r in rows if (r[4] == 'noise' if group == 'noise'
                      else r[1] and (group == 'clean' if r[3] == 'clean'
                      else group == 'noisy' or group in r[2:5]))]
            counts = [[sum(int(r[col]) > 0 for r in subset[offset::2])
                       for offset in (0, 1)] for col in (7, 10)]
            print(group, len(subset)//2, *counts)
    for source in (*noises, 'all'):
        values = [[float(r[4]), float(r[5])] for r in signal if source in (r[2], 'all')]
        print(source, 'SI-SDR (dB)', np.mean(values, axis=0).round(2))
    print('Noise-only after local VAD',
          [sum(int(r[3]) for r in read('gate')[i::2]) for i in (0, 1)])


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('task', choices=['prepare', 'score', 'vad', 'signal', 'gate', 'report'])
    parser.add_argument('root', type=Path)
    args = parser.parse_args()
    root = args.root
    out = root / 'pairs'
    if args.task in ('score', 'vad'):
        score(args.task == 'vad')
    else:
        {'prepare': prepare, 'signal': signal_quality, 'gate': gate, 'report': report}[args.task]()
