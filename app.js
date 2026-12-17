/* 
 * SILENT CLASSROOM SIMULATION — standalone virtual hardware model.
 * This file mirrors the Arduino firmware state machine in a browser.
 * It never claims to read a physical microphone or control physical outputs.
 *
 * Virtual input: noise slider -> simulated MAX4466 peak-to-peak ADC.
 * Processing: 70 ms attack / 650 ms release, threshold + 6 ADC hysteresis.
 * Timing: 1.5 s quiet grace; 300 s accumulated noisy qualification.
 * Alarm: red LED latches; virtual buzzer auto-mutes after 300 s.
 * SILENCE clears the alert but suppresses retrigger until a quiet reset.
 * Calibration changes only the displayed percentage baseline.
 * Speed buttons accelerate virtual timers, not the signal filter.
 */
(()=>{'use strict';
const $=id=>document.getElementById(id);
const canvas=$('wave'),ctx=canvas.getContext('2d');
const noise=$('noise'),sensitivity=$('sensitivity'),threshold=$('threshold'),mode=$('mode');
const WARNING_MS=300000,BUZZER_MAX_MS=300000,QUIET_GRACE_MS=1500,HYSTERESIS=6;
const ATTACK_MS=70,RELEASE_MS=650,FIXED_THRESHOLD=50;
let fullScale=250,webThreshold=50,filtered=25,noiseDetected=false,episodeActive=false;
let alarmLatched=false,buzzerMuted=false,alarmSuppressed=false;
let noisyAccumulatedMs=0,lastLoudVirtualMs=0,quietSinceVirtualMs=null,alarmStartedVirtualMs=0;
let speed=1,virtualNow=0,phase=0,modulation=0,frequency=7,nextFrequency=0;
let history=Array(180).fill(25),calibrated=false,displayBaseline=0,calibrating=false,calibrationEnd=0,calibrationSamples=[];
let audioContext=null,oscillator=null,gainNode=null,buzzerInterval=null,testTimer=null;
let lastFrame=performance.now(),frameHandle=0;
const activeThreshold=()=>mode.value==='fixed'?FIXED_THRESHOLD:webThreshold;
const releaseThreshold=()=>Math.max(0,activeThreshold()-HYSTERESIS);
const percentage=()=>Math.max(0,Math.min(100,Math.round((filtered-displayBaseline)/Math.max(1,fullScale-displayBaseline)*100)));
const formatTime=ms=>{const s=Math.max(0,Math.floor(ms/1000));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
function setAudioStatus(message){$('audioStatus').textContent=message}
function resize(){const r=canvas.getBoundingClientRect(),d=window.devicePixelRatio||1;canvas.width=Math.max(1,Math.round(r.width*d));canvas.height=Math.max(1,Math.round(r.height*d));ctx.setTransform(d,0,0,d,0,0);draw()}
function draw(){
 const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
 ctx.clearRect(0,0,w,h);
 const left=45,right=10,top=15,bottom=24,pw=Math.max(1,w-left-right),ph=Math.max(1,h-top-bottom);
 const yFor=v=>top+ph-(Math.max(0,Math.min(1023,v))/1023)*ph;
 const xFor=i=>left+i/(history.length-1)*pw;
 // Ten major horizontal divisions with five subdivisions per major division.
 for(let i=0;i<=50;i++){const x=left+i/50*pw;ctx.beginPath();ctx.strokeStyle=i%5===0?'#28513f':'#10271e';ctx.moveTo(x,top);ctx.lineTo(x,top+ph);ctx.stroke()}
 for(let i=0;i<=40;i++){const y=top+i/40*ph;ctx.beginPath();ctx.strokeStyle=i%5===0?'#28513f':'#10271e';ctx.moveTo(left,y);ctx.lineTo(left+pw,y);ctx.stroke()}
 // Vertical axis uses the same 0..1023 ADC range as the hardware monitor.
 ctx.fillStyle='#83a995';ctx.font='9px monospace';ctx.textAlign='right';ctx.textBaseline='middle';
 [1023,768,512,256,0].forEach(v=>ctx.fillText(String(v),left-6,yFor(v)));
 ctx.textAlign='center';ctx.textBaseline='top';for(let i=0;i<=10;i+=2)ctx.fillText(String(i),left+i/10*pw,top+ph+5);
 ctx.strokeStyle='#47735d';ctx.setLineDash([2,5]);ctx.beginPath();ctx.moveTo(left,yFor(512));ctx.lineTo(left+pw,yFor(512));ctx.stroke();ctx.setLineDash([]);
 // Threshold is a real reference to the active simulated Arduino threshold.
 const ty=yFor(activeThreshold());ctx.save();ctx.strokeStyle='#ffd34d';ctx.lineWidth=1.5;ctx.setLineDash([7,5]);ctx.beginPath();ctx.moveTo(left,ty);ctx.lineTo(left+pw,ty);ctx.stroke();ctx.setLineDash([]);
 ctx.fillStyle='#ffe19a';ctx.font='9px monospace';ctx.textAlign='left';ctx.textBaseline='bottom';ctx.fillText('TRIG '+activeThreshold()+' ADC',left+5,Math.max(top+10,ty-3));ctx.restore();
 // Phosphor glow pass and sharp trace show the simulated filtered ADC readings.
 ctx.save();ctx.beginPath();history.forEach((v,i)=>{const x=xFor(i),y=yFor(v);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});
 ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#3fffc1';ctx.lineWidth=6;ctx.shadowColor='#36ffc0';ctx.shadowBlur=12;ctx.stroke();
 ctx.shadowBlur=0;ctx.strokeStyle='#baffdf';ctx.lineWidth=1.7;ctx.stroke();
 const lx=xFor(history.length-1),ly=yFor(history[history.length-1]);ctx.fillStyle='#d5ffea';ctx.shadowColor='#45ffc5';ctx.shadowBlur=10;ctx.beginPath();ctx.arc(lx,ly,2.6,0,Math.PI*2);ctx.fill();ctx.restore();
 $('scopeReadout').textContent='ADC '+Math.round(filtered)+' · SIMULATED LIVE';
}
function setLed(id,on,kind){$(id).className='led'+(on?' on '+(kind||''):'')}
function update(){
 const p=percentage(),normal=!episodeActive&&!alarmLatched,warning=episodeActive&&!alarmLatched;
 $('noiseValue').textContent=noise.value+'%';$('sensitivityValue').textContent=fullScale+' ADC';
 $('thresholdValue').textContent=activeThreshold()+' ADC';$('sound').textContent=p+'%';
 $('db').textContent=Math.round(filtered)+' ADC';$('baseline').textContent=calibrated?Math.round(displayBaseline)+' ADC':'NOT SET';
 $('activeThreshold').textContent=activeThreshold()+' ADC';$('state').textContent='STATE,'+(noiseDetected?1:0);
 $('timer').textContent=formatTime(noisyAccumulatedMs);
 $('countdown').textContent=alarmLatched&&!buzzerMuted?formatTime(Math.max(0,BUZZER_MAX_MS-(virtualNow-alarmStartedVirtualMs))):(alarmLatched?'AUTO-MUTED':'—');
 $('adc').textContent=Math.round(filtered);$('progress').style.width=Math.min(100,noisyAccumulatedMs/WARNING_MS*100)+'%';
 setLed('green',normal);setLed('yellow',warning,'yellow');setLed('red',alarmLatched,'red');setLed('buzzer',alarmLatched&&!buzzerMuted,'buzz');
 $('greenText').textContent=normal?'ON':'OFF';$('yellowText').textContent=warning?'FLASHING':'OFF';
 $('redText').textContent=alarmLatched?'ON':'OFF';$('buzzerText').textContent=alarmLatched?(buzzerMuted?'AUTO-MUTED':'ON'):'OFF';
 $('silence').disabled=!alarmLatched;
 const status=$('status');
 if(alarmLatched){status.className='status alert';status.textContent='ALARM LATCHED — Red LED remains ON; virtual buzzer '+(buzzerMuted?'has auto-muted.':'is active.')+' Acknowledge with SILENCE or wait for sustained quiet.'}
 else if(quietSinceVirtualMs!==null&&episodeActive){status.className='status warning';status.textContent='BRIEF QUIET DIP — Qualification timer paused during the 1.5-second quiet grace period.'}
 else if(warning){status.className='status warning';status.textContent='WARNING — Yellow LED flashing. '+formatTime(WARNING_MS-noisyAccumulatedMs)+' of accumulated noisy time remains.'}
 else{status.className='status';status.textContent='NORMAL — Virtual microphone signal is below the active threshold.'}
}
async function audioReady(){
 const C=window.AudioContext||window.webkitAudioContext;if(!C){setAudioStatus('Web Audio unavailable; visual simulation remains active.');return false}
 try{audioContext ||=new C();if(audioContext.state==='suspended')await audioContext.resume();return audioContext.state==='running'}
 catch(e){setAudioStatus('Audio unavailable; visual simulation remains active.');return false}
}
function stopBuzzer(){
 if(buzzerInterval){clearInterval(buzzerInterval);buzzerInterval=null}
 const oldOsc=oscillator,oldGain=gainNode;oscillator=null;gainNode=null;
 if(oldOsc&&oldGain&&audioContext){try{const t=audioContext.currentTime;oldGain.gain.cancelScheduledValues(t);oldGain.gain.setTargetAtTime(0,t,.02);setTimeout(()=>{try{oldOsc.stop();oldOsc.disconnect();oldGain.disconnect()}catch(e){}},150)}catch(e){}}
}
async function startBuzzer(){
 if(!await audioReady())return;stopBuzzer();
 try{oscillator=audioContext.createOscillator();gainNode=audioContext.createGain();oscillator.type='square';oscillator.connect(gainNode);gainNode.connect(audioContext.destination);oscillator.start();
 let high=true;const pulse=()=>{if(!oscillator||!gainNode)return;const t=audioContext.currentTime;gainNode.gain.cancelScheduledValues(t);gainNode.gain.setTargetAtTime(high?.06:.001,t,.015);oscillator.frequency.setTargetAtTime(high?880:660,t,.01);high=!high};
 pulse();buzzerInterval=setInterval(pulse,300);
 }catch(e){setAudioStatus('Buzzer audio failed; visual alert remains active.')}
}
function stopAlertByQuietReset(){
 episodeActive=false;noiseDetected=false;alarmLatched=false;buzzerMuted=false;alarmSuppressed=false;
 noisyAccumulatedMs=0;lastLoudVirtualMs=0;quietSinceVirtualMs=null;alarmStartedVirtualMs=0;stopBuzzer();
}
function activateAlarm(){
 if(alarmLatched||alarmSuppressed)return;
 alarmLatched=true;buzzerMuted=false;alarmStartedVirtualMs=virtualNow;startBuzzer();
}
function silenceAlarm(){
 if(!alarmLatched)return;
 alarmLatched=false;buzzerMuted=true;alarmSuppressed=true;alarmStartedVirtualMs=0;stopBuzzer();
 // Suppression remains until the noisy episode ends through sustained quiet.
}
function simulateFrame(now){
 const elapsed=Math.min(100,Math.max(0,now-lastFrame));lastFrame=now;
 const dt=elapsed/1000,virtualDelta=elapsed*speed;virtualNow+=virtualDelta;
 // Vary the virtual acoustic waveform slowly, like a changing classroom sound.
 if(now>=nextFrequency){frequency=3.5+Math.random()*9.5;nextFrequency=now+650+Math.random()*1500}
 phase=(phase+dt*frequency*Math.PI*2)%(Math.PI*2);modulation=(modulation+dt*.4)%(Math.PI*2);
 // Noise slider creates a peak-to-peak ADC target (0..600). Sensitivity does not
 // change the detector; it only controls the dashboard percentage full-scale.
 const targetADC=Number(noise.value)*4;
 const envelope=targetADC*(.90+.10*(.5+.5*Math.sin(modulation)));
 const attack=targetADC>filtered,tc=attack?ATTACK_MS:RELEASE_MS;
 filtered+=(envelope-filtered)*(elapsed/(tc+elapsed));
 if(calibrating){calibrationSamples.push(filtered);if(now>=calibrationEnd){
  calibrationSamples.sort((a,b)=>a-b);displayBaseline=calibrationSamples[Math.floor((calibrationSamples.length-1)/2)]??filtered;
  calibrated=true;calibrating=false;$('calibrate').disabled=false;$('calibrate').textContent='RECALIBRATE DISPLAY BASELINE';
  $('calibrationStatus').textContent='Display baseline: '+Math.round(displayBaseline)+' ADC. This does not change the alarm threshold.';
 }}
 // Maintain the same threshold + hysteresis state transition as the Arduino.
 const wasNoiseDetected=noiseDetected;
 if(!noiseDetected&&filtered>=activeThreshold())noiseDetected=true;
 else if(noiseDetected&&filtered<releaseThreshold())noiseDetected=false;
 if(noiseDetected){
  if(!episodeActive){episodeActive=true;noisyAccumulatedMs=0}
  // Like firmware, only add elapsed time if both previous and current samples are loud.
  if(wasNoiseDetected)noisyAccumulatedMs+=virtualDelta;
  lastLoudVirtualMs=virtualNow;
 }
 if(episodeActive&&!noiseDetected&&virtualNow-lastLoudVirtualMs>=QUIET_GRACE_MS){
  stopAlertByQuietReset();
 }
 // Alarm qualification counts accumulated noisy time, not time spent in short quiet dips.
 if(episodeActive&&!alarmLatched&&!alarmSuppressed&&noisyAccumulatedMs>=WARNING_MS)activateAlarm();
 // Red alert remains latched after the virtual buzzer auto-mutes.
 if(alarmLatched&&!buzzerMuted&&virtualNow-alarmStartedVirtualMs>=BUZZER_MAX_MS){buzzerMuted=true;stopBuzzer()}
 // Generate a visually varying trace around the filtered peak-to-peak envelope.
 const ripple=Math.sin(phase)*.055+Math.sin(phase*2.03+.6)*.025+Math.sin(phase*3.97+1.1)*.012;
 const sample=Math.max(0,Math.min(1023,filtered*(1+ripple)+(Math.random()-.5)*Math.min(8,filtered*.02)));
 history.push(sample);history.shift();update();draw();
 frameHandle=requestAnimationFrame(simulateFrame);
}
noise.addEventListener('input',update);
sensitivity.addEventListener('input',()=>{fullScale=Number(sensitivity.value);update()});
threshold.addEventListener('input',()=>{webThreshold=Number(threshold.value);update();draw()});
mode.addEventListener('change',()=>{threshold.disabled=mode.value==='fixed';noiseDetected=false;update();draw()});
$('quiet').onclick=()=>{noise.value=10;update()};
$('loud').onclick=()=>{noise.value=85;update()};
$('silence').onclick=()=>{silenceAlarm();update()};
$('calibrate').onclick=()=>{calibrating=true;calibrationSamples=[];calibrationEnd=performance.now()+3000;$('calibrate').disabled=true;$('calibrate').textContent='CALIBRATING…';$('calibrationStatus').textContent='Sampling virtual quiet-room signal for three seconds. Calibration affects only the percentage display.'};
$('reset').onclick=()=>{
 stopAlertByQuietReset();noise.value=10;sensitivity.value=250;fullScale=250;threshold.value=50;webThreshold=50;mode.value='web';threshold.disabled=false;
 filtered=25;displayBaseline=0;calibrated=false;calibrating=false;calibrationSamples=[];$('calibrate').disabled=false;$('calibrate').textContent='CALIBRATE DISPLAY BASELINE';
 $('calibrationStatus').textContent='Calibration not set.';update();draw();
};
$('audio').onclick=async()=>{if(await audioReady()){$('audio').textContent='AUDIO ENABLED';setAudioStatus('Browser audio enabled')}};
$('test').onclick=async()=>{
 if(alarmLatched&&!buzzerMuted){setAudioStatus('Alarm buzzer is already active.');return}
 if(await audioReady()){await startBuzzer();setAudioStatus('Buzzer test playing');clearTimeout(testTimer);testTimer=setTimeout(()=>{if(!alarmLatched||buzzerMuted){stopBuzzer();setAudioStatus('Buzzer test completed')}},1800)}
};
$('fullscreen').onclick=async()=>{try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen()}catch(e){setAudioStatus('Full screen is unavailable in this browser')}};
[1,2,3,4,5,6,7].forEach(value=>{const b=document.createElement('button');b.textContent=value+'×';b.className=value===speed?'active':'';b.onclick=()=>{speed=value;document.querySelectorAll('#speeds button').forEach(x=>x.classList.toggle('active',x===b));$('speedLabel').textContent='Selected: '+speed+'× · virtual timers accelerated; signal filter remains real-time.'};$('speeds').append(b)});
window.addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{lastFrame=performance.now()});
window.addEventListener('pagehide',()=>{cancelAnimationFrame(frameHandle);stopBuzzer();if(audioContext&&audioContext.state!=='closed')audioContext.close()});
threshold.disabled=false;update();resize();frameHandle=requestAnimationFrame(simulateFrame);
})();