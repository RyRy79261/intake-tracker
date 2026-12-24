"""Builds an EDF laid out like a Bittium Faros 180 export from a real Faros 180 recording.

Source: BUT QDB v1.0.0, record 100001 (https://physionet.org/content/butqdb/1.0.0/), CC BY 4.0.
PhysioNet ships it as WFDB, so the header here is rebuilt after a genuine Faros 180 file. The date
is made up to match the mock-up's sample log. The beat-interval (HRV) channel is left empty.
The button presses (PRESSED, seconds) are made up as well.

  python3 make-sample.py 100001_ECG.dat 100001_ACC.dat out.edf START_SECOND SECONDS [REPEAT]
"""
import sys
import numpy as np

ecg, acc, out, a, n = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), int(sys.argv[5])
PRESSED = [31 * 60 + 20, 36 * 60 + 40, 36 * 60 + 41]
rep = int(sys.argv[6]) if len(sys.argv) > 6 else 1
e = np.memmap(ecg, '<i2', 'r')[a * 1000:(a + n) * 1000].reshape(n, 1000)
x = np.memmap(acc, '<i2', 'r').reshape(-1, 3)[a * 100:(a + n) * 100].reshape(n, 100, 3)
sig = [('ECG', 'ECG electrode', 'uV', -32768, 32767, -32768, 32767, '', 1000, '')]
sig += [(f'Accelerometer_{c}', f'{c}-axis', 'mg', -24000, 24000, -24000, 24000, '', 100, '') for c in 'XYZ']
sig += [('Marker', 'Event marker', '', -32768, 32767, -32768, 32767, '', 1, ''),
        ('HRV', 'Heart Rate Variability', 'ms', 0, 65535, -32768, 32767, '', 5, '')]
f = lambda v, w: str(v).ljust(w)[:w]
clock = '14.00.00' if n <= 3600 else '09.00.00'
h = f(0, 8) + f('SAMPLE X X X', 80) + f('Startdate 12-JAN-2027 X X DEVTYPE=Faros180_TZ=+0100', 80)
h += '12.01.27' + clock + f(256 * 7, 8) + f('', 44) + f(n * rep, 8) + f(1, 8) + f(6, 4)
for i, w in enumerate((16, 80, 8, 8, 8, 8, 8, 80, 8, 32)):
    h += ''.join(f(s[i], w) for s in sig)
gain, zero = np.array([17.6975, 23.8046, 17.813]), np.array([-13052, -964, 846])
with open(out, 'wb') as o:
    o.write(h.encode('ascii'))
    for _ in range(rep):
        for i in range(0, n, 600):
            j = min(n, i + 600)
            ch = [np.clip(np.rint((e[i:j] + 12200) / 1.996), -32768, 32767)]
            ch += [np.clip(np.rint((x[i:j, :, c] - zero[c]) / gain[c]), -24000, 24000) for c in range(3)]
            press = np.isin(np.arange(i, j), PRESSED).astype(float)[:, None]
            ch += [press, np.full((j - i, 5), -32768)]
            o.write(np.hstack(ch).astype('<i2').tobytes())
