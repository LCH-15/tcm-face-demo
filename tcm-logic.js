/* Identity, prescription, rendering, integration */
function _probeKey(id){return{forehead:'foreheadA',eye:'eyeL',blink:'blinkB',cheek:'cheekL',nose:'noseB',lip:'lipA'}[id];}

function calculateQuadrant(x,y){
  if(x>=0&&y>=0)return'平衡态';if(x<0&&y>=0)return'应激态';
  if(x<0&&y<0)return'滞缓态';return'潜养态';
}
function calculateDerivedParams(){
  const b=faceData.brightness,s=faceData.saturation,h=faceData.hue,y=faceData.symmetry;
  faceData.shapeComplexity=Math.round(3+b*9);faceData.shapeRadius=60+s*60;
  faceData.layerCount=Math.round(2+y*3);
  const redness=1-Math.min(Math.abs(h-30)/60,1);faceData.noiseScale=redness*.6;
  faceData.rotationSpeed=.003+((faceData.axisY+1)/2)*.017;
  faceData.particleDensity=Math.round(30+((faceData.axisX+1)/2)*90);
}
function calculateIdentity(fd){
  let prefix;
  if(fd.blinkFrequency>.35)prefix='上头';else if(fd.blinkFrequency<.12)prefix='挂机';else prefix='松弛';
  let suffix;
  if(fd.probeFlags.cheekL)suffix='咸鱼';
  else if(fd.probeFlags.foreheadA||fd.probeFlags.lipA)suffix='斗士';
  else if(fd.probes.foreheadA<.45&&fd.probes.lipA<.48)suffix='淡人';
  else suffix='铁人';
  return prefix+suffix;
}
function generateIdentityCode(identity){
  const map={'上头':'ST','松弛':'SC','挂机':'GJ','咸鱼':'XY','斗士':'DS','铁人':'TR','淡人':'DR'};
  let pre='';for(const[k,v]of Object.entries(map)){if(identity.includes(k))pre+=v;}
  pre=pre||'XX';
  return`${pre}-${new Date().toISOString().slice(0,10).replace(/-/g,'')}-${Math.random().toString(36).substring(2,6).toUpperCase()}`;
}
function getDanmuText(zoneId){
  const t=DANMU_TEXT[zoneId];if(!t)return'';
  const key=_probeKey(zoneId),flag=faceData.probeFlags[key],val=faceData.probes[key]||0;
  
  if(zoneId==='blink'){
    if(faceData.blinkFrequency>.35)return t.severe;
    if(faceData.blinkFrequency<.12)return t.mild;
    return t.normal;
  }
  
  if(zoneId==='lip'){
    const dL=faceData.lipDeltaL||0;
    const dB=faceData.lipDeltaB||0;
    if(dL<=-7)return t.darkSevere;
    if(dB>=2)return t.yellowMild;
    return t.normal;
  }
  
  if(zoneId==='forehead'){
    if(val>.58)return t.severe;
    if(val<.42)return t.mild;
    return t.normal;
  }
  
  if(zoneId==='eye'){
    if(val>.60)return t.severe;
    if(val>.50)return t.mild;
    return t.normal;
  }
  
  if(zoneId==='cheek'){
    const dA=faceData.cheekDeltaA||0;
    const dL=faceData.cheekDeltaL||0;
    if(dA>=3.5)return t.hotSevere;
    if(dA>=1)return t.hotMild;
    if(dL<=-6.0)return t.coldSevere;
    return t.normal;
  }
  
  if(zoneId==='nose'){
    if(val>.60)return t.severe;
    if(val>.52)return t.mild;
    return t.normal;
  }
  
  return t.normal;
}
function fireDanmu(text){
  const c=document.getElementById('danmu-container');if(!c)return;
  const el=document.createElement('div');el.className='danmu-item';el.textContent=text;
  el.style.top=(5+Math.random()*50)+'%';
  const speed=8+Math.random()*4;
  el.style.animationDuration=speed+'s';
  c.appendChild(el);el.addEventListener('animationend',()=>el.remove());
}
function getPrescriptionData(quadrant,fd){
  const doses=Object.assign({},HERB_BASE[quadrant]||HERB_BASE['平衡态']);
  if(fd){Object.entries(HERB_ADJUST).forEach(([flag,qMap])=>{
    if(fd.probeFlags[flag]){const herb=qMap[quadrant];if(herb&&doses[herb]!==undefined)doses[herb]+=3;}});}
  const herbs=Object.entries(doses).map(([h,d])=>`${h} ${d}g`);
  const abnormals=[];
  if(fd.probeFlags.foreheadA)abnormals.push('心肺郁热度↑ 印堂红度偏高');
  if(fd.probeFlags.eyeL)abnormals.push('肝肾虚耗度↑ 眼周亮度偏高');
  if(fd.probeFlags.blinkB)abnormals.push('心神焦躁度↑ 眨眼频率偏高');
  if(fd.probeFlags.cheekL)abnormals.push('气血充盈度↓ 双颊亮度偏低');
  if(fd.probeFlags.noseB)abnormals.push('脾胃湿滞度↑ 鼻头黄度偏高');
  if(fd.probeFlags.lipA)abnormals.push('脏腑实热度↑ 唇周红度偏高');
  const advice=ADVICE_MAP[quadrant]||[];
  return{herbs,pathology:PATHOLOGY[quadrant]||'',advice,abnormals,quadrant};
}

function renderResultPanel(){
  const pd=prescriptionData,fd=faceData;
  const identity=fd.identity||'松弛铁人';
  const identityDesc=IDENTITY_DESC[identity]||'';
  const identityImg=IDENTITY_IMG[identity]||'assets/identity/hyper_tank.png';
  const now=new Date().toLocaleString('zh-CN');
  const abnHTML=pd.abnormals.length
    ?pd.abnormals.map(a=>`<div class="opinion">▲ ${a}</div>`).join('')
    :`<div class="opinion">各项指标均在正常范围</div>`;
  const rxHTML=(pd.herbs||[]).map(h=>{
    const p=h.split(' ');return`<div class="rx"><span>${p[0]}</span><span>${p[1]||''}</span></div>`;}).join('');
  const stripPfx=l=>String(l||'').replace(/^[^\u4e00-\u9fa5A-Za-z]+/,'').replace(/^(饮食|运动|起居)\s*[：:]/,'').trim();
  const classify=l=>{const r=String(l||'').trim();if(!r)return null;
    if(/饮食|食物|进食|辛辣|油腻|清淡/.test(r))return{type:'diet',text:stripPfx(r)};
    if(/运动|慢跑|快走|八段锦|太极/.test(r))return{type:'exercise',text:stripPfx(r)};
    return{type:'routine',text:stripPfx(r)};};
  const ag={diet:[],exercise:[],routine:[]};
  (pd.advice||[]).forEach(l=>{const i=classify(l);if(i&&!ag[i.type].includes(i.text))ag[i.type].push(i.text);});
  const dietT=ag.diet.join('；')||'保持饮食均衡即可。';
  const exerT=ag.exercise.join('；')||'保持适度有氧运动。';
  const routT=ag.routine.join('；')||'规律作息，给身体留出恢复时间。';
  const cardsHTML=`
    <div class="card"><h2>判定为【${identity}】</h2><div class="desc-box">${identityDesc}</div></div>
    <div class="card">${abnHTML}</div>
    <div class="card"><h3>调养建议</h3><div class="advice-grid">
      <div class="advice"><span class="advice-mark"></span><b>饮食</b>${dietT}</div>
      <div class="advice"><span class="advice-mark"></span><b>运动</b>${exerT}</div>
      <div class="advice"><span class="advice-mark"></span><b>起居</b>${routT}</div>
    </div></div>
    <div class="card"><h3>代茶饮示例</h3><div class="rx-grid">${rxHTML}</div>
      <div style="font-size:10px;color:#aaa;margin-top:8px;">毕业设计演示，不能用于诊断或自行用药</div></div>`;
  document.getElementById('result-cards').innerHTML=cardsHTML;
  try{document.getElementById('poster-cards').innerHTML=cardsHTML;}catch(e){}
  try{
    document.getElementById('result-hero-img').src=identityImg;
    document.getElementById('result-hero-img').alt=identity;
  }catch(e){}
  try{
    document.getElementById('poster-art-img').src=identityImg;
    document.getElementById('poster-art-img').alt=identity;
  }catch(e){}


}

function autoPrint(){
  const pd=prescriptionData,fd=faceData,now=new Date().toLocaleString('zh-CN');
  const abnL=pd.abnormals.length?pd.abnormals.map(a=>`  ▲ ${a}`):['  — 各项指标均在正常范围'];
  const advL=(pd.advice||[]).map(l=>`  ${l}`);
  const txt=['================================','       中医智能面诊系统         ','================================','',
    `检测时间：${now}`,`编号：${fd.identityCode}`,'',
    '━━━━ 体质判断 ━━━━',`  状态：${fd.quadrant}`,`  病机：${pd.pathology||''}`,'',
    '━━━━ 面部检测结果 ━━━━',...abnL,'',
    '━━━━ 代茶饮示例 ━━━━',...(pd.herbs||[]).map(h=>`  ${h}`),'  （毕业设计演示，不能用于诊断或自行用药）','',
    '━━━━ 调养建议 ━━━━',...advL,'',
    '================================','  本结果仅供参考，不作临床诊断  ','================================'].join('\n');
  console.log('\n=== 小票预览 ===\n'+txt);
}
