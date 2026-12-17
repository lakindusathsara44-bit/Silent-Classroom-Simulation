(()=>{'use strict';
const $=id=>document.getElementById(id),canvas=$('wave'),ctx=canvas.getContext('2d');
const noise=$('noise'),sensitivity=$('sensitivity'),threshold=$('threshold'),mode=$('mode');
const WARNING_SECONDS=300,ALERT_SECONDS=300,GRACE_MS=1500,HYSTERESIS=6;
let fullScale=250,webThreshold=50,filtered=25,warning=false,quietSince=null,warningTime=0,alert=false,alertTime=0;
let speed=1,phase=0,frequency=7,nextFrequency=0,modulation=0,history=Array(180).fill(25);
let calibrated=false,baseline=0,calibrating=false,calEnd=0,samples=[],last=performance.now();
let audioContext=null,oscillator=null,gainNode=null,buzzerInterval=null,testTimer=null;
const activeThreshold=()=>mode.value==='fixed'?50:webThreshold;
const releaseThreshold=()=>Math.max(0,activeThreshold()-HYSTERESIS);
const db=v=>30+70*Math.sqrt(Math.max(0,Math.min(1,v/Math.max(1,fullScale))));
const percent=()=>Math.max(0,Math.min(100,Math.round((filtered-baseline)/Math.max(1,fullScale-baseline)*100)));
const timeText=s=>{s=Math.max(0,Math.ceil(s));return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')};
function setMessage(text){$('audioStatus').textContent=text}
function resize(){const r=canvas.getBoundingClientRect(),d=window.devicePixelRatio||1;canvas.width=Math.max(1,Math.round(r.width*d));canvas.height=Math.max(1,Math.round(r.height*d));ctx.setTransform(d,0,0,d,0,0);draw()}
function draw(){const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;ctx.clearRect(0,0,w,h);ctx.strokeStyle='#20262b';for(let y=25;y<h;y+=35){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}const ty=h-12-activeThreshold()/1023*(h-28);ctx.setLineDash([6,5]);ctx.strokeStyle='#d9b65b';ctx.beginPath();ctx.moveTo(0,ty);ctx.lineTo(w,ty);ctx.stroke();ctx.setLineDash([]);ctx.beginPath();ctx.lineWidth=2;ctx.strokeStyle='#63c7d5';history.forEach((v,i)=>{const x=i/(history.length-1)*w,y=h-12-v/1023*(h-28);if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)});ctx.stroke();ctx.fillStyle='#d9b65b';ctx.font='9px Arial';ctx.fillText('ADC THRESHOLD',9,Math.max(14,ty-7))}
function led(id,on,kind){$(id).className='led'+(on?' on '+(kind||''):'')}
function update(){const p=percent(),isWarning=warning&&!alert,isNormal=!warning&&!alert;
$('noiseValue').textContent=noise.value+'%';$('sensitivityValue').textContent=fullScale+' ADC';$('thresholdValue').textContent=activeThreshold()+' ADC';
$('sound').textContent=p+'%';$('db').textContent=Math.round(db(filtered))+' dB';$('baseline').textContent=calibrated?Math.round(db(baseline))+' dB':'NOT SET';$('activeThreshold').textContent=activeThreshold()+' ADC';$('state').textContent='STATE,'+(warning?1:0);$('timer').textContent=timeText(warningTime);$('countdown').textContent=alert?timeText(ALERT_SECONDS-alertTime):'—';$('adc').textContent=Math.round(filtered);$('progress').style.width=Math.min(100,warningTime/WARNING_SECONDS*100)+'%';
led('green',isNormal);led('yellow',isWarning,'yellow');led('red',alert,'red');led('buzzer',alert,'buzz');
$('greenText').textContent=isNormal?'ON':'OFF';$('yellowText').textContent=isWarning?'FLASHING':'OFF';$('redText').textContent=alert?'ON':'OFF';$('buzzerText').textContent=alert?'ON':'OFF';$('silence').disabled=!alert;
const status=$('status');if(alert){status.className='status alert';status.textContent='ALERT ACTIVE — Red LED and buzzer are ON. Auto-off in '+timeText(ALERT_SECONDS-alertTime)+'.'}else if(warning&&quietSince!==null){status.className='status warning';status.textContent='BRIEF SOUND DIP — Warning timer held during the 1.5-second quiet grace period.'}else if(warning){status.className='status warning';status.textContent='WARNING — Yellow LED flashing. Five-minute qualification timer running.'}else{status.className='status';status.textContent='NORMAL — Sound is below the active threshold.'}
}
async function audioReady(){const C=window.AudioContext||window.webkitAudioContext;if(!C){setMessage('Web Audio unavailable; visual simulation still works.');return false}try{audioContext ||=new C();if(audioContext.state==='suspended')await audioContext.resume();return audioContext.state==='running'}catch(e){setMessage('Audio unavailable; visual simulation still works.');return false}}
function stopBuzzer(){if(buzzerInterval){clearInterval(buzzerInterval);buzzerInterval=null}const o=oscillator,g=gainNode;oscillator=null;gainNode=null;if(o&&g&&audioContext){try{g.gain.setTargetAtTime(0,audioContext.currentTime,.02);setTimeout(()=>{try{o.stop();o.disconnect();g.disconnect()}catch(e){}},120)}catch(e){}}}
async function startBuzzer(kind){if(!await audioReady())return;stopBuzzer();try{oscillator=audioContext.createOscillator();gainNode=audioContext.createGain();oscillator.type='square';oscillator.connect(gainNode);gainNode.connect(audioContext.destination);oscillator.start();let high=true;const beep=()=>{if(!oscillator||!gainNode)return;gainNode.gain.setTargetAtTime(high?.06:.001,audioContext.currentTime,.015);oscillator.frequency.setTargetAtTime(high?880:660,audioContext.currentTime,.01);high=!high};beep();buzzerInterval=setInterval(beep,300)}catch(e){setMessage('Buzzer audio failed; visual alert remains active.')}}
function stopAlert(){alert=false;alertTime=0;stopBuzzer()}
function startAlert(){if(alert)return;alert=true;alertTime=0;startBuzzer('alert')}
function tick(now){if(document.hidden){last=now;requestAnimationFrame(tick);return}const ms=Math.min(500,Math.max(0,now-last)),dt=ms/1000;last=now;
if(now>=nextFrequency){frequency=3.5+Math.random()*9.5;nextFrequency=now+650+Math.random()*1500}phase=(phase+dt*frequency*Math.PI*2)%(Math.PI*2);modulation=(modulation+dt*.4)%(Math.PI*2);
const target=Number(noise.value)/100*fullScale,tc=target>filtered?70:650;filtered+=(target-filtered)*Math.min(1,ms/(tc+ms));
if(calibrating){samples.push(filtered);if(now>=calEnd){samples.sort((a,b)=>a-b);baseline=samples[Math.floor((samples.length-1)/2)]||filtered;calibrated=true;calibrating=false;$('calibrate').disabled=false;$('calibrate').textContent='RECALIBRATE QUIET ROOM';$('calibrationStatus').textContent='Calibration complete: '+Math.round(baseline)+' ADC · '+Math.round(db(baseline))+' estimated dB.'}}
const amplitude=Math.min(245,Math.max(2,filtered*(.22+.1*(.5+.5*Math.sin(modulation))))),wave=Math.sin(phase)*.78+Math.sin(phase*2.03+.6)*.16+Math.sin(phase*3.97+1.1)*.06;
history.push(Math.max(0,Math.min(1023,filtered+wave*amplitude+(Math.random()-.5)*amplitude*.035)));history.shift();
if(!warning&&filtered>=activeThreshold()){warning=true;quietSince=null}else if(warning&&filtered<releaseThreshold()){if(quietSince===null)quietSince=now;if(now-quietSince>=GRACE_MS){warning=false;quietSince=null;warningTime=0}}else if(warning)quietSince=null;
const simSeconds=dt*speed;if(alert){alertTime+=simSeconds;if(alertTime>=ALERT_SECONDS){stopAlert();warning=false;quietSince=null;warningTime=0}}else if(warning&&quietSince===null){warningTime+=simSeconds;if(warningTime>=WARNING_SECONDS)startAlert()}
update();draw();requestAnimationFrame(tick)}
noise.addEventListener('input',update);sensitivity.addEventListener('input',()=>{fullScale=Number(sensitivity.value);update()});threshold.addEventListener('input',()=>{webThreshold=Number(threshold.value);update();draw()});mode.addEventListener('change',()=>{threshold.disabled=mode.value==='fixed';warning=false;warningTime=0;quietSince=null;update();draw()});
$('quiet').onclick=()=>{noise.value=10;update()};$('loud').onclick=()=>{noise.value=85;update()};
$('silence').onclick=()=>{if(alert){stopAlert();warning=false;warningTime=0;quietSince=null;update()}};
$('calibrate').onclick=()=>{calibrating=true;samples=[];calEnd=performance.now()+3000;$('calibrate').disabled=true;$('calibrate').textContent='CALIBRATING…';$('calibrationStatus').textContent='Sampling virtual room noise for 3 seconds. Keep the level steady.'};
$('reset').onclick=()=>{stopAlert();warning=false;warningTime=0;quietSince=null;noise.value=10;sensitivity.value=250;fullScale=250;threshold.value=50;webThreshold=50;mode.value='web';threshold.disabled=false;filtered=25;baseline=0;calibrated=false;calibrating=false;$('calibrationStatus').textContent='Calibration not set.';update();draw()};
$('audio').onclick=async()=>{if(await audioReady()){ $('audio').textContent='AUDIO ENABLED';setMessage('Audio enabled')}};
$('test').onclick=async()=>{if(alert){setMessage('Alert buzzer is already active.');return}if(await audioReady()){await startBuzzer('test');setMessage('Buzzer test playing');clearTimeout(testTimer);testTimer=setTimeout(()=>{if(!alert){stopBuzzer();setMessage('Buzzer test completed')}},1800)}};
$('fullscreen').onclick=async()=>{try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen()}catch(e){setMessage('Full screen is unavailable in this browser') }};
const speedValues=[1,1.5,2,3,5,6,7,8,9,10];speedValues.forEach(value=>{const b=document.createElement('button');b.textContent=value+'×';b.className=value===speed?'active':'';b.onclick=()=>{speed=value;document.querySelectorAll('#speeds button').forEach(x=>x.classList.toggle('active',x===b));$('speedLabel').textContent='Selected: '+speed+'× · five simulated minutes take '+Math.round(WARNING_SECONDS/speed)+' seconds'};$('speeds').append(b)});
window.addEventListener('resize',resize);document.addEventListener('visibilitychange',()=>last=performance.now());window.addEventListener('pagehide',()=>{stopBuzzer();if(audioContext&&audioContext.state!=='closed')audioContext.close()});
threshold.disabled=false;update();resize();requestAnimationFrame(tick);
})();