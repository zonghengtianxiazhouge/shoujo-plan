"""Regenerate the excerpt's two original sound designs (Python stdlib + ffmpeg).
No recordings, external samples, dialogue, or network access.
"""
import array, math, pathlib, random, subprocess, tempfile, wave
root = pathlib.Path(__file__).resolve().parents[3] / "assets/game-content"
hz = 24000
def encode(name, values):
    with tempfile.TemporaryDirectory() as tmp:
        wav = pathlib.Path(tmp, "r.wav")
        with wave.open(str(wav), "wb") as w:
            w.setparams((1, 2, hz, 0, "NONE", "NONE"))
            w.writeframes(array.array("h", (round(max(-.98, min(.98, n))*32767) for n in values)).tobytes())
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(wav), "-c:a", "libvorbis", "-q:a", "4", str(root / name)], check=True)
notes = [(0.45, 52), (1.8, 59), (2.65, 62), (4.3, 57), (6.15, 50), (6.53, 57), (9.20, 61), (10.4, 59), (13.0, 54), (14.0, 57), (16.2, 52)]
def felt(t):
    sound = 0.
    for start, midi in notes:
        a=t-start
        if 0<=a<5:
            f=440*2**((midi-69)/12)
            attack=1-math.exp(-a*100);decay=math.exp(-a*1.25)
            sound += .24*attack*decay*(math.sin(2*math.pi*f*a)+.34*math.exp(-a*1.4)*math.sin(2*math.pi*(f*2+.35)*a)+.12*math.exp(-a*1.8)*math.sin(2*math.pi*(f*3+.7)*a))
    return sound*min(1,t*2,max(0,(21-t)*.65))
def paper():
    rng=random.Random(82);lp=0
    for i in range(round(.76*hz)):
        t=i/hz; n=rng.random()*2-1; lp=.78*lp+.22*n
        env=.15*math.exp(-((t-.17)/.068)**2)+.26*math.exp(-((t-.32)/.095)**2)+.09*math.exp(-((t-.52)/.027)**2)
        yield (n-lp)*env*(.47+.53*math.sin(660*t)**2)
encode("bgm/after-school.ogg", (felt(i/hz) for i in range(21*hz)))
encode("sound/after-school-paper.ogg", paper())
