import json, math, subprocess, sys
from array import array
from pathlib import Path
p=Path('artifacts'); report=json.loads((p/'dj-set.json').read_text()); sr=48000
x=array('f'); x.frombytes(subprocess.check_output(['ffmpeg','-v','error','-i',str(p/'dj-set.webm'),'-ac','1','-ar',str(sr),'-f','f32le','-']))
if sys.byteorder!='little': x.byteswap()
assert abs(len(x)/sr-report['requestedSeconds'])<2
n=round(sr*.02); silent=sum(sum(v*v for v in x[i:i+n])/n < 1e-6 for i in range(n,len(x)-n,n)); assert silent==0,silent
for stage in report['stages']:
 keep=stage.get('keep');
 if keep is None: continue
 t=stage['checkAt']+0.4; a=x[round(t*sr):round((t+.4)*sr)]; values=[]
 for i,f in enumerate([220,330,440,550]):
  w=2*math.pi*f/sr; v=2*abs(sum(s*complex(math.cos(j*w),-math.sin(j*w)) for j,s in enumerate(a)))/len(a); values.append(round(v,5))
  assert v>.03 if i in keep else v<.004,(stage['label'],f,v)
 stage['pcmAmplitudes']=values
report.update(pcmSeconds=len(x)/sr,quietInterior20msWindows=silent); (p/'dj-set-pcm.json').write_text(json.dumps(report,indent=2)+'\n'); print('Decoded seconds:',len(x)/sr,'quiet 20 ms interior windows:',silent,'tone-checked stages:',sum('pcmAmplitudes' in s for s in report['stages']))
