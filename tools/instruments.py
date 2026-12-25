"""Pack recorded instrument notes into one small MP3 per instrument plus a table saying where each note starts.
usage: python -I tools/instruments.py <downloads> <public/assets/snd>
The recordings come from: guitar, github.com/nbrosowsky/tonejs-instruments at 622c2f1; banjo, github.com/gleitz/midi-js-soundfonts at 044fab8;
harmonica and drums, github.com/sgossner/VCSL at c1ea7bc. Who made them and on what terms is in public/credits.txt."""
import glob, json, os, subprocess, sys
import numpy as np
SRC, OUT = sys.argv[1], sys.argv[2]; SR = 44100; os.makedirs(OUT, exist_ok=True)
N = {n: i for i, n in enumerate(['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B'])}; N.update(Db=1, Eb=3, Gb=6, Ab=8, Bb=10)
midi = lambda s: N[s[:-1]] + 12 * (int(s[-1]) + 1)
def rd(f):
    b = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).copy()
def trim(x, ln, pre=.004, th=.02):
    a = np.abs(x); i = int(np.argmax(a > a.max() * th)); x = x[max(0, i - int(pre * SR)):]; x = x[:int(ln * SR)]; k = min(len(x), int(.12 * SR)); x[-k:] *= np.linspace(1, 0, k) ** 1.5; x[:32] *= np.linspace(0, 1, 32); return x
def pitch(x, m):
    """measure how far a note is from where it should be, in cents"""
    s = x[int(.12 * SR):int(.12 * SR) + 32768]
    if len(s) < 8192: return 0
    F = np.abs(np.fft.rfft(s * np.hanning(len(s)), 1 << 18)); f0 = 440 * 2 ** ((m - 69) / 12); best = (0, 0)
    for c in np.arange(-60, 61, 1.0):
        f = f0 * 2 ** (c / 1200); v = sum(F[int(round(f * h * (1 << 18) / SR))] / h ** .5 for h in range(1, 7)); best = max(best, (v, c))
    return best[1]
def pack(name, notes, kbps):
    y = [np.zeros(int(.1 * SR)), np.r_[np.ones(24), -np.ones(24)] * .9, np.zeros(int(.15 * SR))]; at = sum(map(len, y)); mark = .1; tab = []
    for key, x, cents in notes: tab.append([key, round((at / SR) - mark, 4), round(len(x) / SR, 3), round(float(cents), 1)]); y += [x, np.zeros(int(.09 * SR))]; at += len(y[-1]) + len(x)
    y = np.concatenate(y).astype(np.float32); subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-b:a', f'{kbps}k', f'{OUT}/{name}.mp3'], input=y.tobytes(), check=True); T[name] = tab
    print(name, len(tab), 'notes', round(len(y) / SR, 1), 's', os.path.getsize(f'{OUT}/{name}.mp3') // 1024, 'KB', 'tuning', [round(float(n[2])) for n in notes])
T = {}
g = []
for f in sorted(glob.glob(f'{SRC}/tone/samples/guitar-acoustic/*.wav'), key=lambda f: midi(os.path.basename(f)[:-4])):
    m = midi(os.path.basename(f)[:-4]); x = trim(rd(f), 3.4 if m < 60 else 2.6, th=.05); g.append((m, x / np.sqrt(np.mean(x[:SR // 2] ** 2)) * .16, pitch(x, m)))
pack('guitar', [(m, np.clip(x, -.98, .98), c) for m, x, c in g], 80)
b = []
for f in sorted(glob.glob(f'{SRC}/banjo/*.mp3'), key=lambda f: midi(os.path.basename(f)[:-4])): m = midi(os.path.basename(f)[:-4]); x = trim(rd(f), 1.8, th=.05); b.append((m, x / np.sqrt(np.mean(x[:SR // 3] ** 2)) * .15, pitch(x, m)))
pack('banjo', [(m, np.clip(x, -.98, .98), c) for m, x, c in b], 80)
h = []
for f in sorted(glob.glob(f'{SRC}/vcsl/Aerophones/Free Aerophones/Harmonica-Hohner-Special20-C/Sustains/Vib/*.wav'), key=lambda f: midi(f[:-4].split('_')[-1])): m = midi(f[:-4].split('_')[-1]); x = trim(rd(f), 3.2, th=.04); h.append((m, x / np.sqrt(np.mean(x[SR // 5:SR] ** 2)) * .16, pitch(x, m)))
pack('harmonica', [(m, np.clip(x, -.98, .98), c) for m, x, c in h], 64)
C = f'{SRC}/vcsl/Membranophones/Struck Membranophones/Conga/'
D = [('bass', 'Tumba_HitN_v3', 1.1, .9), ('bassq', 'Tumba_HitN_v2', .9, .6), ('tone', 'Conga_HitN_v3', .8, .8), ('toneq', 'Conga_HitN_v2', .7, .5), ('slap', 'Quinto_HitFM1_v2', .5, .8), ('tap', 'Quinto_HitN_v1', .4, .4)]
pack('drum', [(f'{k}.{r}', (lambda x: x / np.abs(x).max() * v)(trim(rd(f'{C}{f}_rr{r}_Sum.wav'), ln, th=.06)), 0) for k, f, ln, v in D for r in (1, 2)], 96)
json.dump(T, open(f'{OUT}/notes.json', 'w'), separators=(',', ':'))
