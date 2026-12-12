# Check real recorded audio relative to independently captured input events.
import array, json, math, pathlib, subprocess, sys
base=pathlib.Path('artifacts'); sr=48000
pcm=array.array('f'); pcm.frombytes(subprocess.check_output(['ffmpeg','-v','error','-i',str(base/'four-decks.webm'),'-ac','1','-ar',str(sr),'-f','f32le','-']))
if sys.byteorder!='little': pcm.byteswap()
assert 4<len(pcm)/sr<15, 'unexpected recording length'
# All tested tones have an integer number of cycles in 100 ms.
notes=(220,330,440,550)
stages={'all':(0,1,2,3),'left':(0,2),'right':(1,3),'left_again':(0,2),'fader':(0,)}
marks=json.loads((base/'pcm-four-decks-markers.json').read_text())
assert [m['stage'] for m in marks]==list(stages)

def fit(hz, width):
    omega=2*math.pi*hz/sr
    return ([math.cos(i*omega) for i in range(width)],[math.sin(i*omega) for i in range(width)])

def amp(signal, start, values):
    ca,sa=values; a=b=0
    for i,(c,s) in enumerate(zip(ca,sa)):
        v=signal[i+start];a+=v*c;b+=v*s
    return 2*math.hypot(a,b)/len(ca)

# 10 ms pilot windows spanning the full clip. On-media clock, independent
# of application gain state. Require a single distinct contiguous marker.
small=sr//100; large=sr//10
for m in marks:
    v=fit(m['tag'],small)
    hits=[i for i in range(len(pcm)//small) if amp(pcm,i*small,v)>.04]
    assert len(hits)>=3 and len(hits)<=6 and hits==list(range(hits[0],hits[-1]+1)), f'invalid pilot {m["stage"]}: {hits}'
    m['pcmTime']=hits[0]/100
for i,m in enumerate(marks):
    first=marks[0]
    assert abs((m['pcmTime']-first['pcmTime'])-(m['audioClock']-first['audioClock']))<.08,f'pilot and audio-clock disagree for {m["stage"]}'
    assert i==0 or m['pcmTime']-marks[i-1]['pcmTime']>=.95,f'missing dwell: {m["stage"]}'

coeffs=[fit(f,large) for f in notes]
segments={}
for i,m in enumerate(marks):
    stage=m['stage']; keep=stages[stage]; t=m['pcmTime']; next_t=marks[i+1]['pcmTime'] if i+1<len(marks) else len(pcm)/sr
    # 100 ms windows every 20 ms; ignore pilot itself + 10 ms margin. Once
    # settled, require every subsequent window through the hold to pass.
    offsets=list(range(60,round(min(920,(next_t-t)*1000-100)-100)+1,20))
    windows=[[amp(pcm,round((t+ms/1000)*sr),c) for c in coeffs] for ms in offsets]
    floor=.03 if stage=='all' else .02
    good=[all(a>floor if k in keep else a<.004 for k,a in enumerate(w)) for w in windows]
    assert len(windows)>=18,f'not enough recorded hold time for {stage}'
    first=next((j+1 for j,value in reversed(list(enumerate(good))) if not value),0)
    # Count the END of the first known-correct window. Differs from UI time
    # by a bounded mix-graph/codec/10 ms pilot offset, not speaker latency.
    delay=offsets[first]+100 if first<len(offsets) else None
    if delay is None or delay>350:
        print('FAIL stage',stage,'settled at',delay,'ms; limits',[(ms,[round(a,5) for a in w]) for ms,w in zip(offsets,windows)],file=sys.stderr)
        raise AssertionError(f'{stage}: PCM did not settle by 350 ms and stay settled')
    segments[stage]={'settledByMs':delay,'checkedUntilMs':offsets[-1]+100,'amplitudes':[round(a,5) for a in windows[first]],'maximumExcluded':max((w[j] for w in windows[first:] for j in range(4) if j not in keep),default=0)}
print(json.dumps(segments,indent=2)); (base/'pcm-four-decks.json').write_text(json.dumps({'segments':segments,'markers':marks,'referenceHardware':'Headless Chromium recording, not physical latency or an underrun test.'},indent=2)+'\n')
