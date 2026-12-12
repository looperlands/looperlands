// Interaction study. Only the artwork comes from gameplay. All values are illustrative.
const stage = document.querySelector('main');
const menu = document.querySelector('#menu');
const panel = document.querySelector('.popup');
const notice = document.querySelector('.notice');
const query = new URLSearchParams(location.search);
stage.classList.toggle('corners', query.has('corners'));
function fit() {
  stage.style.scale = Math.min(innerWidth / 1216, innerHeight / 620, 1.5);
}
fit();
window.addEventListener('resize', fit);
const actions = [
  ['Character','B','B'], ['Inventory','Z','Y'], ['Journal','X','View'],
  ['Map','M','R3'], ['Chat','Enter',''], ['Settings','C',''], ['Controls','','']
];
const samples = [
  ['cpotion_s','Small potion',3], ['m88ncherry','Cherries',7], ['m88nburger','Burger',2],
  ['m88nmushroom','Mushroom',4], ['cpotion_l','Large potion',2],
  ['FOREST_KEY','Forest key',1], ['GREEN_PEARL','Green pearl',5], ['ICEBOUNDCRYSTAL','Icebound crystal',1],
  ['m88nfishingpole','Fishing rod',1], ['m88nmap','Map fragment',1]
];
const summaries = {
  Character:[['Level','12'],['Health','96 / 120'],['Weapon','Sword'],['Class','Rogue']],
  Journal:[['Quests','2 active'],['Field Guide','32 discoveries']],
  Map:[['Town','You are here']],
  Chat:[['World','1 online'],['My map','1 online'],['Direct messages','0 new'],['Emotes','']],
  Settings:[['Combat',''],['Display',''],['Interface',''],['Audio','']],
  Controls:[['Move','WASD / Stick'],['Interact','E / L3'],['Menu','Esc / Start'],['Select','Enter / A'],['Back','Esc / B'],['Quick slots','1–4 / D-pad']]
};
let view = '', rootIndex = 0, fromMenu = false, usingPad = false;
function controls() {return [...panel.querySelectorAll('button')]}
function select(button, focus = true) {
  if (!button) return;
  for (const candidate of controls()) candidate.classList.toggle('selected',candidate===button);
  if (focus) button.focus({preventScroll:true});
  if (view === 'Menu') rootIndex = controls().indexOf(button);
  if (button.dataset.item) {
    const [,name,qty] = samples[button.dataset.item];
    panel.querySelector('.summary').innerHTML = '<strong>'+name+'</strong>'+qty+' in your bag';
  }
}
function draw(title, nested = false) {
  view = title;
  fromMenu = nested;
  panel.hidden = !title;
  panel.classList.toggle('detail', title !== 'Menu');
  menu.setAttribute('aria-expanded', title === 'Menu');
  panel.setAttribute('aria-label', title || 'Menu');
  panel.replaceChildren();
  if (!title) return;
  if (title === 'Menu') {
    for (const [label, key, pad] of actions) {
      if (label === 'Settings') panel.append(document.createElement('hr'));
      const row = document.createElement('button');
      row.className = 'row';
      row.innerHTML = label+'<small>'+(usingPad?pad:key)+'</small>';
      row.onclick = () => draw(label,true);
      panel.append(row);
    }
    select(controls()[rootIndex]);
    return;
  }
  panel.innerHTML = '<header><h1>'+title+'</h1><button aria-label="Close">×</button></header>';
  panel.querySelector('button').onclick = back;
  if (title === 'Inventory') {
    const items = document.createElement('div');
    items.className = 'items';
    samples.forEach(([art,name,qty],i) => {
      const item = document.createElement('button');
      item.setAttribute('aria-label',name);
      item.dataset.item = i;
      item.innerHTML = '<img alt="" src="../../../client/img/3/item-'+art+'.png">'+(qty>1?'<small>'+qty+'</small>':'');
      item.onclick = () => select(item);
      items.append(item);
    });
    panel.append(items);
    panel.insertAdjacentHTML('beforeend','<div class="summary"></div>');
    select(items.firstChild);
  } else {
    panel.insertAdjacentHTML('beforeend','<div class="summary">'+summaries[title].map(([key,value])=>'<p>'+key+'<b>'+value+'</b></p>').join('')+'</div>');
    select(panel.querySelector('button'));
  }
}
function back() {draw(fromMenu?'Menu':'')}
function toggle() {draw(view?'':'Menu')}
function move(delta) {
  const all = controls();
  const index = all.findIndex(b => b.classList.contains('selected'));
  if (!all.length) return;
  select(all[(index+delta+all.length*5)%all.length]);
}
function command(key) {
  if (key==='Escape') return view ? back() : toggle();
  if (view) {
    const stride = view==='Inventory'?5:1;
    const steps = {ArrowDown:stride,ArrowUp:-stride,ArrowLeft:-1,ArrowRight:1,Tab:1,Prev:-1};
    if (steps[key]) return move(steps[key]);
    if (key==='Enter'||key===' ') return panel.querySelector('.selected')?.click();
  }
  const action = actions.find(([,hotkey])=>hotkey && hotkey.toLowerCase()===key.toLowerCase());
  if(action) draw(view===action[0]?'':action[0]);
}
menu.onclick = toggle;
document.querySelector('#vitals').onclick = () => draw(view==='Character'?'':'Character');
stage.querySelectorAll('[data-go]').forEach(button=>button.onclick=()=>draw(view===button.dataset.go?'':button.dataset.go));
stage.querySelector('.world').onclick = () => draw('');
panel.addEventListener('pointermove',e=>{
  const button = e.target.closest('button');
  if (button && !button.classList.contains('selected')) select(button);
});
function mode(pad) {
  if (pad === usingPad) return;
  usingPad = pad;
  if (view==='Menu') draw('Menu');
}
document.addEventListener('pointermove',()=>mode(false));
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey) return;
  mode(false);
  if(!view && ['Tab','Enter',' '].includes(e.key) && e.target!==document.body) return;
  if(!view && e.key==='Tab') return;
  e.preventDefault();
  command(e.shiftKey && e.key==='Tab'?'Prev':e.key);
});
let previous = new Map();
function poll(){
  const pad = navigator.getGamepads?.()[0];
  const down = new Map();
  if(pad) {
    const bindings = view ? {0:'Enter',1:'Escape',9:'Escape',12:'ArrowUp',13:'ArrowDown',14:'ArrowLeft',15:'ArrowRight'}
                          : {1:'b',3:'z',8:'x',9:'Escape',11:'m'};
    for(const [index,key] of Object.entries(bindings)) if(pad.buttons[index]?.pressed) down.set(index,key);
    if(view && Math.abs(pad.axes[1])>.55) down.set('axisY',pad.axes[1]>0?'ArrowDown':'ArrowUp');
    if(view && Math.abs(pad.axes[0])>.55) down.set('axisX',pad.axes[0]>0?'ArrowRight':'ArrowLeft');
    for(const [control,key] of down) if(!previous.has(control)){mode(true);command(key);break}
  }
  previous = down;
  requestAnimationFrame(poll);
}
poll();
if(query.has('menu')) draw('Menu');
if(query.has('bag')) draw('Inventory',true);
