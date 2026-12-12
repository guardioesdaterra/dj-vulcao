import array, math, subprocess, json, pathlib
SR=48000
def pcm(name):
 p=array.array('f'); p.frombytes(subprocess.check_output(['ffmpeg','-v','error','-i',f'artifacts/{name}.webm','-ac','1','-ar',str(SR),'-f','f32le','-']));return p
def rms(a): return math.sqrt(sum(x*x for x in a)/len(a))
def tail(name):
 p=pcm(name); onset=next(i for i,v in enumerate(p) if abs(v)>.075);return rms(p[onset+int(.12*SR):onset+int(.30*SR)])
def thd3(name):
 a=pcm(name)[int(.85*SR):int(1.10*SR)]; n=len(a)
 def amp(f): return abs(sum(x*complex(math.cos(i*math.tau*f/SR),-math.sin(i*math.tau*f/SR)) for i,x in enumerate(a)))/n
 return amp(1320)/max(amp(440),1e-9)
dry,wet=[tail('pulse-'+m) for m in ['dry','wet']]; d,w=[thd3('tone-'+m) for m in ['dry','wet']];print('Reverb tail RMS dry/wet:',dry,wet,'; Drive H3/fundamental dry/wet:',d,w);assert wet>.003 and wet>dry*5;assert w>.10 and w>d*10

pathlib.Path("artifacts/fx-pcm.json").write_text(json.dumps({"reverbDryRms":dry,"reverbWetRms":wet,"driveDryH3":d,"driveWetH3":w},indent=2)+"\n")
