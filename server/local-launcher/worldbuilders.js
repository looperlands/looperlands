(() => {
    'use strict';
    const fetchData = (...args) => (window.ToolboxMapData?.fetch || fetch)(...args);
    const C = window.MapmakerAuthoring;
    const el = (tag, text = '', attrs = {}) => Object.assign(document.createElement(tag), {textContent:text, ...attrs});
    const link = (screen, values = {}) => '#' + screen + '/?' + new URLSearchParams(values);
    const clone = value => JSON.parse(JSON.stringify(value));
    const labels = {mechanisms:'Mechanisms',events:'Triggers & events',dialogues:'Dialogue tree editor',scenes:'Scene manager'};
    let fieldId = 0;
    async function request(url, body) {const response=await fetchData(url,{signal:AbortSignal.timeout(45000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const value=await response.json();if(!response.ok)throw new Error(value.error||'This authoring request failed. Try again.');return value;}
    function button(parent, label, run, attrs = {}) {const b=el('button',label,{type:'button',...attrs});b.onclick=run;parent.append(b);return b;}
    function section(parent, heading, help) {const s=el('section','',{className:'world-section'});s.append(el('h3',heading));if(help)s.append(el('p',help,{className:'field-hint'}));parent.append(s);return s;}
    function renderText(parent,text) {window.ToolboxDialogueEditor.appendPreview(parent,text||'');}
    function make(tool) {
        const pane=document.getElementById(tool+'-pane');if(!pane)return;
        const intro=tool==='mechanisms'?'Connect floor controls or scene signals to a map trigger or a hidden layer.':tool==='events'?'Connect game events, conditions and actions. Link a trigger to an entrance to control its gate.':tool==='dialogues'?'Build branching NPC conversations with choices, conditions and quest actions.':'Create map regions and shape their ambience with lighting, weather, parallax and music.';
        pane.innerHTML=`<header class="pane-heading"><h2>${labels[tool]}</h2><p>${intro} <a href="#documentation/mapmaker-${tool==='scenes'?'atmosphere':tool==='mechanisms'?'events':tool}">Read the guide</a>${tool==='scenes'?' · <a href="#documentation/mapmaker-visuals">Visual recipes</a>':''}</p></header><div class="world-toolbar"><div class="field"><label for="${tool}-map">Map</label><select id="${tool}-map"></select></div><button type="button" class="world-reload">Reload</button><button type="button" class="world-save primary" disabled>Save ${tool==='mechanisms'?'mechanisms':tool==='events'?'rules':tool==='dialogues'?'conversations':'scenes'}</button><a class="world-build" href="#build">Build this map</a></div><p class="world-status" role="status" aria-live="polite">Choose a map.</p><div class="asset-discard world-discard" hidden><p>Discard the unsaved changes to continue?</p><button type="button" class="world-discard-yes">Discard changes</button><button type="button" class="world-discard-no">Keep editing</button></div><div class="world-workspace" hidden><aside class="world-list-sidebar"><label for="${tool}-search">Search ${tool==='mechanisms'?'mechanisms':tool==='events'?'rules':tool==='dialogues'?'conversations':'scenes'}</label><input id="${tool}-search" type="search" class="world-search"><div class="world-new"></div><div class="world-list" aria-label="${labels[tool]} entries"></div></aside><div class="world-content"></div></div>`;
        const $=selector=>pane.querySelector(selector), state={data:null,selected:-1,node:null,original:'',busy:false,boot:null,loaded:false,sequence:0,simulation:null,setup:{level:1,items:{},kills:{},openQuests:[],readyQuests:[],completedQuests:[],choices:[],triggers:[]}};
        let pending, atmosphereDraw, sceneCanvas, atmosphereRecenter;
        const draft=()=>JSON.stringify({entries:state.data.entries,...(tool==='scenes'?{weather:state.data.weather??null}:{})});
        const dirty=()=>!!state.data&&draft()!==state.original;
        function status(text,error=false){$('.world-status').textContent=text;$('.world-status').classList.toggle('error',error);}
        function controls(){const busy=state.busy;$('.world-save').disabled=busy||!dirty();$('.world-reload').disabled=busy;$('#'+tool+'-map').disabled=busy;$('.world-content').inert=busy;$('.world-list-sidebar').inert=busy;}
        function touch(){state.simulation=null;controls();status(dirty()?'Unsaved changes · '+state.data.source:'Loaded '+state.data.source);renderList();if(tool==='dialogues'){drawGraph();if($('.conversation-player'))renderConversation();}if($('.rule-trace'))$('.rule-trace').replaceChildren(el('p','Rule changed. Simulate again.'));}
        function guard(action){if(state.busy)return;if(!dirty())return action();pending=action;$('.world-discard').hidden=false;$('.world-discard-no').focus();}
        $('.world-discard-yes').onclick=()=>{const run=pending;pending=undefined;$('.world-discard').hidden=true;run?.();};$('.world-discard-no').onclick=()=>{pending=undefined;$('.world-discard').hidden=true;};
        function field(parent,label,object,key,options={}) {
            const wrap=el('div','',{className:'field'}),id=tool+'-field-'+(++fieldId),input=el(options.choices?'select':options.multiline?'textarea':'input','',{id});
            if(options.choices){for(const choice of options.choices)input.append(el('option',choice.name??choice.label??String(choice.id),{value:String(choice.id)}));if(object[key]!==undefined&&!options.choices.some(c=>String(c.id)===String(object[key])))input.prepend(el('option',String(object[key])+' · unavailable',{value:String(object[key])}));}
            else if(!options.multiline)input.type=options.type||'text';
            input.value=object[key]??'';if(options.multiline)input.rows=options.rows||3;input.required=options.required!==false;
            if(options.type==='number'||options.type==='range'){input.min=String(options.min??0);input.max=String(options.max??100000);input.step=String(options.step??1);}
            if(options.maxLength)input.maxLength=options.maxLength;
            input.oninput=()=>{object[key]=options.type==='number'||options.type==='range'?(input.value===''?null:Number(input.value)):input.value;touch();options.update?.();};
            if(options.change)input.onchange=()=>{object[key]=input.value;touch();options.change();};
            wrap.append(el('label',label,{htmlFor:id}),input);if(options.hint)wrap.append(el('span',options.hint,{className:'field-hint'}));parent.append(wrap);if(options.entityType)window.ToolboxEntityPicker.attach(input,{type:options.entityType,label});return input;
        }
        function check(parent,label,object,key,update){const input=el('input','',{type:'checkbox',checked:!!object[key]}),wrap=el('label','',{className:'asset-check'});wrap.append(input,document.createTextNode(label));input.onchange=()=>{object[key]=input.checked;update?.();touch();};parent.append(wrap);return input;}
        function grid(parent){const row=el('div','',{className:'asset-field-grid'});parent.append(row);return row;}
        function referenceField(parent,definition,object,key=definition.key,update){
            if(tool==='events'&&key==='stage'&&current()?.when.type==='tile.action') {
                const stages=state.data.catalog.tileActions.find(a=>a.id===object.action)?.stages||[];
                return field(parent,definition.label,object,key,{choices:[{id:'',name:'Any successful action'},...stages],required:false});
            }
            const rows=state.data.catalog[definition.source]||[];
            if(definition.free){const input=field(parent,definition.label,object,key,{update});const id=tool+'-values-'+fieldId,dl=el('datalist','',{id});for(const row of rows)dl.append(el('option',row.name,{value:String(row.id)}));input.setAttribute('list',id);parent.append(dl);return input;}
            return field(parent,definition.label,object,key,{entityType:{items:'item',inventory:'item',mobs:'mob',npcs:'npc'}[definition.source],choices:rows.map(row=>({...row,name:row.name+' · '+row.id})),update,
                ...(tool==='events'&&definition.source==='tileActions'?{change:()=>{delete object.stage;renderEditor();}}:{})});
        }
        function formatted(parent,label,object,key,maxLength=2000){const input=field(parent,label,object,key,{multiline:true,maxLength});window.ToolboxDialogueEditor.attach(input);return input;}
        function snapshot(){state.original=draft();}
        function current(){return state.data?.entries[state.selected];}
        function entryLabel(row){if(tool!=='scenes')return row.name||row.id||'Unnamed';return row.sceneId==='*'?'Whole map default':row.name||'Unnamed scene · '+row.sceneId;}
        function renderList(){const list=$('.world-list');if(!state.data)return;const query=$('.world-search').value.toLowerCase();list.replaceChildren();state.data.entries.forEach((row,index)=>{if(![entryLabel(row),row.id,row.sceneId].join(' ').toLowerCase().includes(query))return;const b=button(list,entryLabel(row),()=>{state.selected=index;state.node=tool==='dialogues'?row.start:null;state.simulation=null;renderEditor();renderList();},{ariaPressed:String(index===state.selected)});if(tool==='scenes'){const scene=sceneFor(row);window.MapLocation.mark(b,{mapId:state.data.mapId,x:scene.x,y:scene.y});}});if(!list.childElementCount)list.append(el('p',state.data.entries.length?'No entries match.':'No local entries yet.',{className:'field-hint'}));}
        function unique(prefix){let n=1;while(state.data.entries.some(r=>(r.id||r.sceneId)===prefix+'_'+n)||state.data.catalog.builtScenes?.some(r=>String(r.id)===prefix+'_'+n))n++;return prefix+'_'+n;}
        function defaults(spec){return Object.fromEntries(spec.fields.map(f=>[f.key,f.number?(f.min||1):f.free?(state.data.catalog[f.source]?.[0]?.id||'boss-defeated'):f.source?(state.data.catalog[f.source]?.[0]?.id||''):f.multiline?'The path is open.':'']));}
        function addEntry(preset=false){if(!state.data||state.busy)return;
            let row;
            if(tool==='mechanisms')row={id:unique('mechanism'),name:'New mechanism',match:'all',inputs:[{type:'plate',x:null,y:null}],output:{type:'trigger',id:''}};
            if(tool==='events'){const when={type:'player.killed_mob',options:{mob:state.data.catalog.mobs.find(m=>/boss/i.test(m.name))?.id||state.data.catalog.mobs[0]?.id||''}};row={id:unique('rule'),name:preset?'Boss activates a gate trigger':'New rule',enabled:true,when,conditions:[],actions:preset?[{type:'trigger.activate',options:{trigger:state.data.catalog.doors.find(d=>d.trigger&&!d.inverted)?.trigger||'boss-defeated'}},{type:'send_notification',options:{message:'The boss is defeated.'}}]:[{type:'send_notification',options:{message:'Well done, friend!'}}]};}
            if(tool==='dialogues'){row={id:unique('conversation'),name:'New conversation',npc:state.data.catalog.npcs[0]?.id||'',key:'',start:'welcome',nodes:{welcome:{text:'Hello, friend. How can I help?',options:[{text:'Tell me about this place.',goto:'about',conditions:[]},{text:'Goodbye.',goto:'goodbye',conditions:[]}],actions:[]},about:{text:'There is always something new to discover here.',goto:'welcome',options:[],actions:[]},goodbye:{text:'Safe travels!',options:[],actions:[]}}};}
            if(tool==='scenes'){
                const template=$('.scene-template').value, sceneId=unique('scene');
                row={sceneId,weatherExposure:template==='cave'||template==='camp'?'indoor':'outdoor',name:'New scene',x:0,y:0,w:Math.min(16,state.data.catalog.width),h:Math.min(16,state.data.catalog.height),atmosphere:sceneAtmosphere(sceneId,template)};
                state.drawScene=sceneId;state.data.entries.splice(1,0,row);state.selected=1;
            } else {state.data.entries.push(row);state.selected=state.data.entries.length-1;}
            state.node=row.start;state.simulation=null;$('.world-search').value='';touch();renderEditor();}

        async function load(mapId){const token=++state.sequence;state.busy=true;controls();status('Loading '+labels[tool].toLowerCase()+'…');try{const data=await request('./api/world-authoring?'+new URLSearchParams({mapId,tool}));if(token!==state.sequence)return;state.data=data;if(tool==='scenes'){await window.ToolboxEnvironment.loadImages();window.MapmakerCanvas.invalidate(mapId);}snapshot();state.selected=tool==='scenes'&&data.entries.length>1?1:data.entries.length?0:-1;state.node=current()?.start;state.simulation=null;$('#'+tool+'-map').value=mapId;$('.world-build').href=link('build',{map:mapId});$('.world-workspace').hidden=false;renderList();renderEditor();status('Loaded '+data.source+' · '+(tool==='scenes'?data.entries.length-1+' scenes':data.entries.length+' local entries')+'.');}catch(error){if(token===state.sequence)status(error.message,true);}finally{if(token===state.sequence){state.busy=false;controls();}}}
        async function boot(){if(state.boot)return state.boot;if(state.loaded)return;state.boot=(async()=>{try{const data=await request('./api/world-authoring');$('#'+tool+'-map').replaceChildren(...data.maps.map(id=>el('option',id,{value:id})));state.loaded=true;await load(window.ToolboxNavigation.params().get('map')||window.ToolboxMapData?.preferred(data.maps[0])||data.maps[0]);}catch(error){state.loaded=false;status(error.message,true);}})().finally(()=>{state.boot=null;});return state.boot;}
        async function save(){if(!state.data||state.busy)return;const form=$('.world-editor-form');if(form&&!form.reportValidity())return;state.busy=true;controls();status('Saving '+state.data.source+'…');try{const result=await request('./api/world-authoring',{mapId:state.data.mapId,tool,revision:state.data.revision,entries:state.data.entries,...(tool==='scenes'?{weather:state.data.weather??null}:{})});state.data=result;snapshot();renderList();renderEditor();status('Saved '+result.source+'. Start a fresh local session to load these changes. Build first if map artwork has changed.');}catch(error){status(error.message,true);}finally{state.busy=false;controls();}}
        function renderEditor(){atmosphereDraw=null;atmosphereRecenter=null;sceneCanvas?.destroy();sceneCanvas=null;const content=$('.world-content');content.replaceChildren();const row=current();if(!row){content.append(el('h3',tool==='mechanisms'?'Connect your first control':tool==='events'?'Create a game rule':tool==='dialogues'?'Create a branching conversation':'Create a scene atmosphere'),el('p',tool==='mechanisms'?'Choose New mechanism, place a control and select its output.':tool==='events'?'Use New rule or the boss preset, then choose When, If and Then blocks.':tool==='dialogues'?'Use New conversation to create connected dialogue nodes. Existing bundled conversations continue until you target the same NPC type or routine.':'Use Add atmosphere override to configure the whole map or a specific scene. Original Tiled settings remain available by removing an override.'));return;}
            const form=el('form','',{className:'world-editor-form'});form.onsubmit=e=>{e.preventDefault();save();};form.addEventListener('invalid',event=>{for(let node=event.target.parentElement;node&&node!==form;node=node.parentElement)if(node.tagName==='DETAILS')node.open=true;},true);content.append(form);
            if(tool==='mechanisms')renderMechanism(form,row);
            if(tool==='events')renderRule(form,row);if(tool==='dialogues')renderTree(form,row);if(tool==='scenes')renderScene(form,row);
            if(tool==='scenes')return;
            const remove=el('div','',{className:'world-remove'});button(remove,tool==='mechanisms'?'Delete mechanism':tool==='events'?'Delete rule':tool==='dialogues'?'Delete conversation':'Remove override',()=>{state.data.entries.splice(state.selected,1);state.selected=Math.min(state.selected,state.data.entries.length-1);state.node=current()?.start;touch();renderEditor();}, {className: 'destructive'});form.append(remove);
        }
        function renderMechanism(form,row) {
            const catalog=state.data.catalog;
            const options=ids=>ids.map(id=>({id,name:id}));
            const setup=section(form,'Connection','Floor controls are shared. Plates stay on while occupied. Switches toggle when the first player steps on.');
            const basics=grid(setup);
            field(basics,'Name',row,'name',{maxLength:100});
            field(basics,'Activate when',row,'match',{choices:[{id:'all',name:'All inputs are on'},{id:'any',name:'Any input is on'}]});
            const destination=section(form,'Output','Use the same Trigger ID in Doors & portals or Triggers & events. A hidden layer changes the terrain for everyone.');
            const output=grid(destination);
            const targets=[{id:'trigger',name:'Map trigger'}];
            if(catalog.layers.length)targets.push({id:'layer',name:'Hidden layer'});
            field(output,'Target',row.output,'type',{choices:targets,change:()=>{
                row.output.id=row.output.type==='layer'?catalog.layers[0]:'';
                renderEditor();
            }});
            if(row.output.type==='layer')field(output,'Layer',row.output,'id',{choices:options(catalog.layers)});
            else referenceField(output,{key:'id',label:'Trigger ID',source:'triggers',free:true},row.output);
            const inputs=section(form,'Inputs');
            const sources=[{id:'plate',name:'Pressure plate'},{id:'switch',name:'Toggle switch'}];
            if(catalog.signals.length)sources.push({id:'signal',name:'Scene signal'});
            if(row.output.type==='layer')sources.push({id:'trigger',name:'Map trigger'});
            const points=[],fields=[];
            let selected=0;
            const draw=()=>{
                const placed=points.filter(p=>Number.isInteger(p.x)&&Number.isInteger(p.y));
                sceneCanvas?.set({points:placed,selected:placed.indexOf(points[selected]),collisions:true});
            };
            function place(i) {
                selected=i;
                fields.forEach(({pick},j)=>pick.setAttribute('aria-pressed',String(i===j)));
                draw();
            }
            row.inputs.forEach((input,i)=>{
                const line=grid(inputs);
                field(line,'Source '+(i+1),input,'type',{choices:sources,change:()=>{
                    const type=input.type;
                    row.inputs[i]=type==='signal'?{type,id:catalog.signals[0]}:type==='trigger'?{type,id:''}:
                        {type,x:input.x??null,y:input.y??null};
                    touch();renderEditor();
                }});
                if(input.type==='signal')field(line,'Scene signal',input,'id',{choices:options(catalog.signals)});
                else if(input.type==='trigger')referenceField(line,{key:'id',label:'Trigger ID',source:'triggers',free:true},input);
                else {
                    const index=points.length;
                    points.push(input);
                    const x=field(line,'Tile X',input,'x',{type:'number',min:1,max:catalog.width-1,update:draw});
                    const y=field(line,'Tile Y',input,'y',{type:'number',min:1,max:catalog.height-1,update:draw});
                    window.MapLocation.fields(x,y,()=>state.data.mapId);
                    const pick=button(line,'Place '+(index+1)+' on map',()=>place(index));
                    fields.push({x,y,pick});
                }
                if(row.inputs.length>1)button(line,'Remove input',()=>{row.inputs.splice(i,1);touch();renderEditor();});
            });
            if(row.inputs.length<12)button(inputs,'Add input',()=>{
                row.inputs.push({type:'plate',x:null,y:null});touch();renderEditor();
            });
            if(!points.length)return;
            const preview=section(form,'Control positions','Choose a control above and click a walkable tile. Red tiles are blocked.');
            sceneCanvas=window.MapmakerCanvas.attach(preview,state.data.mapId,{onPick:p=>{
                Object.assign(points[selected],p);
                fields[selected].x.value=p.x;
                fields[selected].y.value=p.y;
                touch();draw();
            }});
            place(Math.max(0,points.findIndex(p=>p.x==null||p.y==null)));
        }

        function blocks(parent,rows,vocabulary,kind){const container=el('div','',{className:'world-blocks'});parent.append(container);
            function draw(){container.replaceChildren();rows.forEach((block,index)=>{const wrap=el('div','',{className:'world-block'});wrap.append(el('h4',(kind==='action'?'Action ':'Condition ')+(index+1)));const row=grid(wrap);field(row,'Type',block,'type',{choices:Object.entries(vocabulary).map(([id,s])=>({id,name:s.label})),change:()=>{block.options=defaults(vocabulary[block.type]);draw();}});if(kind==='condition')check(row,'Invert this condition',block,'not');const spec=vocabulary[block.type];if(spec)for(const f of spec.fields){if(f.source)referenceField(row,f,block.options);else if(f.multiline)formatted(row,f.label,block.options,f.key);else field(row,f.label,block.options,f.key,{type:f.number?'number':'text',min:f.min,max:f.max});}const actions=el('div','',{className:'world-inline-actions'});button(actions,'Move up',()=>{[rows[index-1],rows[index]]=[rows[index],rows[index-1]];touch();draw();},{disabled:index===0});button(actions,'Move down',()=>{[rows[index+1],rows[index]]=[rows[index],rows[index+1]];touch();draw();},{disabled:index===rows.length-1});button(actions,'Remove '+kind,()=>{rows.splice(index,1);touch();draw();}, {className: 'destructive'});wrap.append(actions);container.append(wrap);});button(container,'Add '+kind,()=>{const type=Object.keys(vocabulary)[0];rows.push({type,options:defaults(vocabulary[type]),...(kind==='condition'?{not:false}:{})});touch();draw();});}draw();}
        function renderRule(form,rule){const identity=section(form,'Rule');const row=grid(identity);field(row,'Rule ID',rule,'id',{maxLength:64});field(row,'Name',rule,'name',{maxLength:120});check(identity,'Enable this rule',rule,'enabled');
            const when=section(form,'When','The event starts this rule. All conditions below must pass.');field(when,'Event',rule.when,'type',{choices:Object.entries(C.events).map(([id,s])=>({id,name:s.label})),change:()=>{rule.when.options=defaults(C.events[rule.when.type]);renderEditor();}});for(const f of C.events[rule.when.type]?.fields||[])referenceField(when,f,rule.when.options);
            blocks(section(form,'If','Every condition must match. Leave empty to run on every matching event.'),rule.conditions,C.conditions,'condition');
            blocks(section(form,'Then','Actions run in order. A failed action stops this chain. Trigger state is shared by players on this map.'),rule.actions,C.actions,'action');
            const gates=section(form,'Gate connections','A trigger controls entrances whose Trigger ID matches. Other entrance conditions still apply. Set Trigger ID in Doors & portals before testing a gate.');
            if(!state.data.catalog.doors.length)gates.append(el('p','No entrances are available on this map.'));
            const choice={door:state.data.catalog.doors[0]?.id||''};field(gates,'Entrance',choice,'door',{choices:state.data.catalog.doors,change:()=>renderConnection()});const connection=el('p');gates.append(connection);function renderConnection(){const door=state.data.catalog.doors.find(d=>d.id===choice.door);connection.replaceChildren();if(!door)return;connection.append(window.MapLocation.coordinate(state.data.mapId,door.x,door.y),' · '+(door.trigger?'Trigger: '+door.trigger+(door.inverted?' (inactive opens this gate)':' (active opens this gate)'):'No Trigger ID configured')+' · ',el('a','Open entrance editor',{href:link('doors',{map:state.data.mapId,object:door.id})}));}renderConnection();
            const preview=section(form,'Preview this rule','Simulates the selected event and conditions without changing the game. Quest actions are requests; gameplay still validates quest progress.');playerSetup(preview);button(preview,'Simulate event',()=>simulateRule(rule),{className:'primary'});preview.append(el('div','',{className:'rule-trace',role:'status'}));}
        function playerSetup(parent){const details=el('details','',{className:'world-player-setup'});details.append(el('summary','Preview player state'));parent.append(details);const row=grid(details),setup=state.setup;
            const level=field(row,'Preview level',setup,'level',{type:'number',min:1,max:1000});level.oninput=()=>{setup.level=Number(level.value);state.simulation=null;renderConversation();};
            function ids(key,label,source){const choices=[...(state.data.catalog[source]||[])];if(!choices.length)return;const wrap=el('div','',{className:'field'}),id=tool+'-setup-'+key,select=el('select','',{id,multiple:true,size:4});for(const c of choices)select.append(el('option',c.name+' · '+c.id,{value:String(c.id),selected:setup[key].includes(String(c.id))}));select.onchange=()=>{setup[key]=[...select.selectedOptions].map(o=>o.value);state.simulation=null;renderConversation();};wrap.append(el('label',label,{htmlFor:id}),select);row.append(wrap);}
            ids('openQuests','Received quests','quests');if(tool==='dialogues')ids('readyQuests','Ready to report','quests');ids('completedQuests','Completed quests','quests');
            for(const [key,label]of [['choices','Remembered choice IDs · one per line'],['triggers','Active trigger IDs · one per line']]){const value={text:setup[key].join('\n')},input=field(details,label,value,'text',{multiline:true,required:false});input.oninput=()=>{setup[key]=input.value.split('\n').map(s=>s.trim()).filter(Boolean);state.simulation=null;renderConversation();};}
            function quantities(key,label,source){const s=section(details,label);function draw(){s.replaceChildren(el('h4',label));for(const [id,amount]of Object.entries(setup[key])){const wrap=el('div','',{className:'world-quantity'}),name=state.data.catalog[source].find(r=>String(r.id)===id)?.name||id;wrap.append(el('span',name));const input=el('input','',{type:'number',min:'0',max:'100000',value:String(amount),ariaLabel:label+' '+name});input.oninput=()=>{setup[key][id]=Number(input.value);state.simulation=null;renderConversation();};wrap.append(input);button(wrap,'Remove',()=>{delete setup[key][id];draw();state.simulation=null;renderConversation();}, {className: 'destructive'});s.append(wrap);}const row=el('div','',{className:'world-quantity'}),select=el('select','',{ariaLabel:'Add '+label.toLowerCase()});for(const entry of state.data.catalog[source])select.append(el('option',entry.name+' · '+entry.id,{value:String(entry.id)}));row.append(select);window.ToolboxEntityPicker.attach(select,{type:source==='items'?'item':'mob',label:'Add '+label.toLowerCase()});button(row,'Add',()=>{if(select.value){setup[key][select.value]=(setup[key][select.value]||0)+1;draw();state.simulation=null;renderConversation();}});s.append(row);}draw();}
            quantities('items','Inventory',tool==='dialogues'?'inventory':'items');quantities('kills','Mob defeats','mobs');
        }
        function simulateRule(rule){const trace=$('.rule-trace'),s=clone(state.setup),lines=[];trace.replaceChildren();const p=rule.when.options;
            if(!rule.enabled){trace.append(el('p','This rule is disabled.'));return;}
            if(rule.when.type==='player.killed_mob')s.kills[p.mob]=(s.kills[p.mob]||0)+1;
            if(rule.when.type==='player.looted_item')s.items[p.item]=(s.items[p.item]||0)+1;
            if(rule.when.type==='quest.completed')s.completedQuests=[...new Set([...s.completedQuests,p.quest])];
            if(rule.when.type==='trigger.activated')s.triggers=[...new Set([...s.triggers,p.trigger])];
            if(rule.when.type==='trigger.deactivated')s.triggers=s.triggers.filter(t=>t!==p.trigger);
            lines.push('When: '+C.events[rule.when.type].label);
            for(const c of rule.conditions){const pass=C.condition(c,s);lines.push((pass?'Pass: ':'Stop: ')+(c.not?'NOT ':'')+C.conditions[c.type].label);if(!pass){for(const line of lines)trace.append(el('p',line));return;}}
            for(const a of rule.actions){const p=a.options;if(a.type==='trigger.activate'||a.type==='trigger.deactivate'){const enabled=a.type==='trigger.activate',active=s.triggers.includes(p.trigger);if(active===enabled){lines.push('Stop: '+p.trigger+' is already '+(enabled?'active':'inactive')+'.');break;}s.triggers=enabled?[...s.triggers,p.trigger]:s.triggers.filter(t=>t!==p.trigger);lines.push((enabled?'Activate: ':'Deactivate: ')+p.trigger);for(const door of state.data.catalog.doors.filter(d=>d.trigger===p.trigger))lines.push(door.name+': trigger '+(enabled!==door.inverted?'passes':'blocks')+'; other entrance requirements still apply.');}else lines.push(C.actions[a.type].label+': '+(p.message||p.quest||p.sound||p.music||''));}
            for(const line of lines)trace.append(el('p',line));
        }
        function renderTree(form,tree){const identity=section(form,'Conversation');const row=grid(identity);field(row,'Conversation ID',tree,'id',{maxLength:64});field(row,'Name',tree,'name',{maxLength:120});referenceField(row,{label:'NPC type',source:'npcs'},tree,'npc',()=>{if(tree.key){tree.key='';renderEditor();}});
            field(identity,'NPC scope',tree,'key',{choices:[{id:'',name:'Every NPC of this type'},...state.data.catalog.routines.filter(r=>Number(r.npc)===Number(tree.npc)).map(r=>({id:r.id,name:r.name+' · '+r.id}))],required:false});field(identity,'Starting node',tree,'start',{choices:Object.keys(tree.nodes).map(id=>({id,name:id}))});
            if(state.data.catalog.bundledDialogues.some(d=>Number(d.npc)===Number(tree.npc)))identity.append(el('p','This creates a saved replacement for matching bundled NPC conversations. Remove it and rebuild to restore the bundled conversation.',{className:'field-hint'}));
            const graph=section(form,'Conversation map','Select a node to edit it. Arrows show Continue and choice destinations; loops are allowed. All nodes must be reachable from the starting node.');graph.append(el('div','',{className:'dialogue-graph'}));button(graph,'Add node',()=>{let n=1;while(tree.nodes['node_'+n])n++;const id='node_'+n;tree.nodes[id]={text:'New dialogue',options:[],actions:[]};state.node=id;touch();renderEditor();});
            const nodeKey=tree.nodes[state.node]?state.node:tree.start;state.node=nodeKey;const node=tree.nodes[nodeKey];if(!node)return;const edit=section(form,'Node: '+nodeKey);edit.classList.add('dialogue-node-fields');
            const keyObject={id:nodeKey},idInput=field(edit,'Node ID',keyObject,'id',{maxLength:64});idInput.onchange=()=>{const next=idInput.value.trim();if(next===nodeKey)return;if(!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(next)||['constructor','prototype'].includes(next)||Object.hasOwn(tree.nodes,next)){status('Choose a unique node ID starting with a letter.',true);idInput.value=nodeKey;return;}tree.nodes[next]=tree.nodes[nodeKey];delete tree.nodes[nodeKey];if(tree.start===nodeKey)tree.start=next;for(const entry of Object.values(tree.nodes)){if(entry.goto===nodeKey)entry.goto=next;for(const option of entry.options||[])if(option.goto===nodeKey)option.goto=next;}state.node=next;touch();renderEditor();};idInput.oninput=()=>{};
            formatted(edit,'NPC text',node,'text');const mode={mode:node.goto?'continue':node.options?.length?'choices':'end'};field(edit,'After this node',mode,'mode',{choices:[{id:'end',name:'End conversation'},{id:'continue',name:'Continue to another node'},{id:'choices',name:'Let the player choose'}],change:()=>{delete node.goto;node.options=[];if(mode.mode==='continue')node.goto=tree.start;if(mode.mode==='choices')node.options=[{text:'Continue',goto:tree.start,conditions:[]}];touch();renderEditor();}});
            if(node.goto)field(edit,'Continue to',node,'goto',{choices:Object.keys(tree.nodes).map(id=>({id,name:id}))});
            if(mode.mode==='choices'){const options=section(edit,'Player choices');node.options.forEach((option,index)=>{const wrap=el('div','',{className:'world-block'});formatted(wrap,'Choice '+(index+1),option,'text',240);field(wrap,'Go to node',option,'goto',{choices:Object.keys(tree.nodes).map(id=>({id,name:id}))});dialogueConditions(wrap,option.conditions||=([]));button(wrap,'Remove choice',()=>{node.options.splice(index,1);touch();renderEditor();}, {className: 'destructive'});options.append(wrap);});button(options,'Add choice',()=>{node.options.push({text:'New choice',goto:tree.start,conditions:[]});touch();renderEditor();});}
            const actions=section(edit,'On entering this node','Actions run when the player reaches this node. Use a separate node after a choice to give that choice its own quest action.');node.actions||=[];node.actions.forEach((action,index)=>{const wrap=el('div','',{className:'world-block'});field(wrap,'Action',action,'type',{choices:Object.entries(C.dialogueActions).map(([id,s])=>({id,name:s.label})),change:()=>{const type=action.type;for(const key of Object.keys(action))delete action[key];action.type=type;const spec=C.dialogueActions[type];action[spec.field]=spec.source?(state.data.catalog[spec.source][0]?.id||''):'choice-id';touch();renderEditor();}});const spec=C.dialogueActions[action.type];if(spec?.source)referenceField(wrap,{label:spec.label,source:spec.source},action,spec.field);else if(spec)field(wrap,spec.label,action,spec.field);button(wrap,'Remove action',()=>{node.actions.splice(index,1);touch();renderEditor();}, {className: 'destructive'});actions.append(wrap);});button(actions,'Add node action',()=>{node.actions.push({type:'record_choice',choice:'new-choice'});touch();renderEditor();});
            button(edit,'Delete node',()=>{const incoming=Object.entries(tree.nodes).filter(([id,n])=>id!==nodeKey&&(n.goto===nodeKey||(n.options||[]).some(o=>o.goto===nodeKey))).map(([id])=>id);if(tree.start===nodeKey||incoming.length){status('Choose another starting node and remove incoming links before deleting '+nodeKey+(incoming.length?' (linked from '+incoming.join(', ')+')':'')+'.',true);return;}delete tree.nodes[nodeKey];state.node=tree.start;touch();renderEditor();}, {className: 'destructive'});
            const preview=section(form,'Preview as a player','Start from the entry node and choose replies. Conditions use the preview state below. Quest actions are simulated; objectives, eligibility and rewards must be checked in a game session.');playerSetup(preview);button(preview,'Start conversation',()=>{state.simulation={key:tree.start,state:clone(state.setup),history:[],log:[]};advanceConversation(tree.start);},{className:'primary'});preview.append(el('div','',{className:'conversation-player',role:'region',ariaLabel:'Conversation preview'}));drawGraph();renderConversation();
        }
        function dialogueConditions(parent,conditions){const wrap=section(parent,'Choice conditions','All conditions must match for this reply to appear.');conditions.forEach((condition,index)=>{const row=el('div','',{className:'world-block'}),kind={type:condition.if_not||condition.if,not:!!condition.if_not};field(row,'Condition',kind,'type',{choices:Object.entries(C.dialogueConditions).map(([id,s])=>({id,name:s.label})),change:()=>{for(const key of Object.keys(condition))delete condition[key];condition[kind.not?'if_not':'if']=kind.type;const spec=C.dialogueConditions[kind.type];condition[spec.field]=spec.number?1:spec.source?(state.data.catalog[spec.source][0]?.id||''):'choice-id';if(spec.amount)condition.amount=1;touch();renderEditor();}});check(row,'Invert this condition',kind,'not',()=>{delete condition.if;delete condition.if_not;condition[kind.not?'if_not':'if']=kind.type;});const spec=C.dialogueConditions[kind.type];if(spec?.source)referenceField(row,{source:spec.source,label:spec.label},condition,spec.field);else if(spec)field(row,spec.label,condition,spec.field,{type:spec.number?'number':'text',min:1,max:1000});if(spec?.amount)field(row,'Amount',condition,'amount',{type:'number',min:1,max:100000});button(row,'Remove condition',()=>{conditions.splice(index,1);touch();renderEditor();}, {className: 'destructive'});wrap.append(row);});button(wrap,'Add choice condition',()=>{conditions.push({if:'quest_completed',quest:state.data.catalog.quests[0]?.id||''});touch();renderEditor();});}
        function drawGraph(){if(tool!=='dialogues'||!$('.dialogue-graph')||!current())return;const tree=current(),keys=Object.keys(tree.nodes),depth=new Map([[tree.start,0]]),queue=[tree.start];for(let i=0;i<queue.length;i++){const node=tree.nodes[queue[i]];if(!node)continue;for(const next of [node.goto,...(node.options||[]).map(o=>o.goto)].filter(Boolean))if(!depth.has(next)&&tree.nodes[next]){depth.set(next,Math.min(12,depth.get(queue[i])+1));queue.push(next);}}let max=Math.max(0,...depth.values());for(const key of keys)if(!depth.has(key))depth.set(key,max+1);const counts=new Map(),positions=new Map();for(const key of keys){const level=depth.get(key),index=counts.get(level)||0;counts.set(level,index+1);positions.set(key,{x:level*220+12,y:index*90+12});}const width=(Math.max(0,...depth.values())+1)*220,height=Math.max(1,...counts.values())*90+12,ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('width',width);svg.setAttribute('height',height);svg.setAttribute('aria-label','Conversation nodes and branches');
            function node(tag,attrs){const n=document.createElementNS(ns,tag);for(const[k,v]of Object.entries(attrs))n.setAttribute(k,String(v));return n;}
            const defs=node('defs',{}),marker=node('marker',{id:tool+'-arrow',viewBox:'0 0 10 10',refX:9,refY:5,markerWidth:6,markerHeight:6,orient:'auto-start-reverse'});marker.append(node('path',{d:'M 0 0 L 10 5 L 0 10 z',fill:'#596575'}));defs.append(marker);svg.append(defs);
            for(const [key,n]of Object.entries(tree.nodes)){const p=positions.get(key);for(const next of [n.goto,...(n.options||[]).map(o=>o.goto)].filter(Boolean)){const q=positions.get(next);if(!q)continue;svg.append(node('path',{d:`M ${p.x+184} ${p.y+30} C ${p.x+212} ${p.y+30}, ${q.x-24} ${q.y+30}, ${q.x} ${q.y+30}`,fill:'none',stroke:'#aeb8c5','marker-end':'url(#'+tool+'-arrow)'}));}}
            for(const [key,p]of positions){const group=node('g',{role:'button',tabindex:0,'aria-label':'Edit node '+key,'aria-pressed':key===state.node,'class':key===state.node?'selected':''});group.append(node('rect',{x:p.x,y:p.y,width:184,height:60,rx:4}));const id=node('text',{x:p.x+10,y:p.y+22}),line=node('text',{x:p.x+10,y:p.y+43});id.textContent=key+(key===tree.start?' · start':'');line.textContent=(new DOMParser().parseFromString(tree.nodes[key].text,'text/html').body.textContent||'').slice(0,24);group.append(id,line);const select=()=>{state.node=key;renderEditor();};group.onclick=select;group.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select();}};svg.append(group);}$('.dialogue-graph').replaceChildren(svg);
        }
        function advanceConversation(key){try{const tree=current(),simulation=state.simulation;if(!simulation)return;const step=C.previewNode(tree,key,simulation.state);simulation.key=key;simulation.state=step.state;simulation.node=step.node;simulation.log.push(...step.log);simulation.history.push(key);if(simulation.history.length>200){state.simulation=null;status('Preview reached 200 steps. Restart the conversation to continue.',true);}renderConversation();}catch(error){state.simulation=null;status(error.message,true);renderConversation();}}
        function renderConversation(){const parent=$('.conversation-player');if(!parent)return;parent.replaceChildren();const simulation=state.simulation;if(!simulation?.node){parent.append(el('p','Start the conversation to try its choices.',{className:'field-hint'}));return;}const bubble=el('div','',{className:'dialogue-editor-preview'});renderText(bubble,simulation.node.text);parent.append(el('h4',current().name+' · '+simulation.key),bubble);for(const option of simulation.node.options||[]){const choice=button(parent,'',()=>advanceConversation(option.goto));choice.classList.add('dialogue-editor-preview');renderText(choice,option.text);}if(simulation.node.goto)button(parent,'Continue',()=>advanceConversation(simulation.node.goto));else if(!simulation.node.options?.length)parent.append(el('p','Conversation ended.'));parent.append(el('p','Path: '+simulation.history.join(' → '),{className:'field-hint'}));if(simulation.log.length){const log=el('ul');for(const line of simulation.log)log.append(el('li',line));parent.append(log);}}
        function sceneFor(row){return state.data.entries.find(s=>s.sceneId===row.sceneId&&s.sceneId!=='*')||{x:0,y:0,w:state.data.catalog.width,h:state.data.catalog.height,name:'Whole map'};}
        function sceneAtmosphere(sceneId,template='blank') {
            const presets={blank:{cycle:false,dayDarkness:0,nightDarkness:0,color:'#000000',particles:[]},forest:{cycle:true,dayDarkness:0,nightDarkness:.7,color:'#102a24',particles:[{type:'leaves',count:8}]},camp:{cycle:false,dayDarkness:.55,nightDarkness:.7,color:'#101c36',particles:[{type:'fireflies',count:12}]},cave:{cycle:false,dayDarkness:.65,nightDarkness:.65,color:'#151325',particles:[{type:'dust',count:8}]}};
            return {sceneId,music:null,...clone(presets[template]||presets.blank)};
        }
        function renderScene(form,scene) {
            const whole=scene.sceneId==='*', identity=section(form,whole?'Whole map default':'Scene region',whole?'Lighting, music and particles for scenes without their own atmosphere override and tiles outside every scene.':'Scenes are named map regions used by the camera, quests, events and ambience. Changes also apply in production after commit and deployment.');
            if(!whole) {
                const row=grid(identity);field(row,'Scene name',scene,'name',{maxLength:120,required:false,hint:'Quests and events refer to this name. Update those references when renaming.'});
                identity.append(el('p','Scene ID: '+scene.sceneId,{className:'field-hint'}));
                const bounds=grid(identity),inputs={};
                for(const [key,label,max]of [['x','Tile X',state.data.catalog.width-1],['y','Tile Y',state.data.catalog.height-1],['w','Width in tiles',state.data.catalog.width],['h','Height in tiles',state.data.catalog.height]])inputs[key]=field(bounds,label,scene,key,{type:'number',min:key==='w'||key==='h'?1:0,max,update:()=>updateBounds()});
                window.MapLocation.fields(inputs.x,inputs.y,()=>state.data.mapId);
                sceneCanvas=window.MapmakerRegionEditor.attach(identity,state.data.mapId,{label:'Scene area editor. Drag to draw, move or resize the scene. Arrow keys move; Shift and arrows resize.',initialMode:state.drawScene===scene.sceneId?'draw':'select',getRegion:()=>({x:scene.x,y:scene.y,width:scene.w,height:scene.h}),onChange:r=>{Object.assign(scene,{x:r.x,y:r.y,w:r.width,h:r.height});for(const key of Object.keys(inputs))inputs[key].value=scene[key];touch();updateBounds();},onCommit:()=>{state.drawScene=null;}});
                const overlaps=el('p','',{className:'field-hint'});identity.append(overlaps);
                function updateBounds(){sceneCanvas?.refresh();atmosphereRecenter?.();const others=state.data.entries.filter(s=>s.sceneId!=='*'&&s!==scene&&s.x<scene.x+scene.w&&scene.x<s.x+s.w&&s.y<scene.y+scene.h&&scene.y<s.y+s.h);overlaps.textContent=others.length?'Overlaps: '+others.map(s=>s.name||s.sceneId).join(', ')+'. The first scene in the list wins.':'No overlapping scenes.';}
                updateBounds();
                const actions=el('div','',{className:'world-inline-actions'});identity.append(actions);
                button(actions,'Duplicate scene',()=>{const next=clone(scene);next.sceneId=unique('scene');next.name=(scene.name||'Scene').slice(0,110)+' copy';if(next.atmosphere)next.atmosphere.sceneId=next.sceneId;state.data.entries.splice(state.selected,0,next);$('.world-search').value='';touch();renderEditor();});
                for(const [label,offset]of [['Higher priority',-1],['Lower priority',1]])button(actions,label,()=>{const index=state.selected,next=index+offset;[state.data.entries[index],state.data.entries[next]]=[state.data.entries[next],state.data.entries[index]];state.selected=next;touch();renderEditor();},{disabled:state.selected+offset<1||state.selected+offset>=state.data.entries.length});
                button(actions,'Remove scene',()=>{const confirm=section(form,'Remove '+(scene.name||'this scene')+'?','Quests and events that use its name must be updated. Removal takes effect when you save. Reload can discard it.');button(confirm,'Confirm remove scene',()=>{state.data.entries.splice(state.selected,1);state.selected=Math.min(state.selected,state.data.entries.length-1);touch();renderEditor();}, {className: 'destructive'});button(confirm,'Keep scene',()=>confirm.remove());confirm.scrollIntoView({block:'nearest'});}, {className: 'destructive'});
            }
            if(whole){const restore=el('details');restore.append(el('summary','Restore original Tiled scenes'),el('p','Replace the local scene layout with the last built Tiled layout. Atmosphere settings for matching scene IDs are kept. Save to apply.'));button(restore,'Use Tiled scenes',()=>{const original=state.data.entries;state.data.entries=[original.find(s=>s.sceneId==='*'),...state.data.catalog.builtScenes.map(({id,name,x,y,w,h})=>({sceneId:String(id),name:name||'',x,y,w,h,weatherExposure:original.find(s=>s.sceneId===String(id))?.weatherExposure||'auto',atmosphere:original.find(s=>s.sceneId===String(id))?.atmosphere||null}))];state.selected=0;touch();renderEditor();});identity.append(restore);}
            const environmentUi={section,grid,field,check,button,touch,refresh:renderEditor};
            if(whole)window.ToolboxEnvironment.renderWeather(form,state.data,environmentUi);
            else {
                const exposure=section(form,'Outdoor weather','Outdoor scenes share the map weather. Choose Indoor for buildings, caves and sheltered rooms. Automatic uses the original Tiled day/night flag.');
                const choice={value:scene.weatherExposure||'auto'};
                field(exposure,'Weather exposure',choice,'value',{choices:[{id:'auto',name:'Automatic from Tiled'},{id:'outdoor',name:'Outdoor · use map weather'},{id:'indoor',name:'Indoor · sheltered'}],change:()=>{scene.weatherExposure=choice.value;touch();}});
                button(exposure,'Edit map weather',()=>{state.selected=0;renderEditor();renderList();});
            }
            const settings=section(form,'Atmosphere',whole?'The whole map default is optional.':'Give this scene its own lighting, music and particles, or inherit the whole map default and original Tiled settings.');
            const enabled={value:!!scene.atmosphere};check(settings,'Customize atmosphere',enabled,'value',()=>{scene.atmosphere=enabled.value?sceneAtmosphere(scene.sceneId):null;renderEditor();});
            if(scene.atmosphere)renderAtmosphere(form,scene.atmosphere);
            else settings.append(el('p','Using inherited atmosphere.',{className:'field-hint'}));
        }
        function renderAtmosphere(form,config){const scene=sceneFor(config);
            const lighting=section(form,'Lighting & game time','Darkness is 0 for full daylight and 1 for darkness. Use the shared game clock, or customize its dawn, dusk and tint below. Existing scenes retain their original curve until customized.');check(lighting,'Enable day/night cycle',config,'cycle');const row=grid(lighting);field(row,'Day / fixed darkness',config,'dayDarkness',{type:'number',min:0,max:1,step:'any'});field(row,'Night darkness',config,'nightDarkness',{type:'number',min:0,max:1,step:'any'});field(row,'Lighting tint',config,'color',{type:'color'});
            check(lighting,'Bioluminescent fish at night (tile-based water)',config,'bioluminescentFish');
            window.ToolboxEnvironment.render(form,config,{section,grid,field,check,button,touch,refresh:renderEditor});
            const music=section(form,'Scene music');const musicValue={track:config.music===null?'__inherit':config.music};field(music,'Music track',musicValue,'track',{choices:[{id:'__inherit',name:'Keep Tiled music'},{id:'',name:'Silence'},...state.data.catalog.music],required:false,change:()=>{config.music=musicValue.track==='__inherit'?null:musicValue.track;touch();updateAudio();}});const audio=el('audio','',{controls:true,preload:'none'});music.append(audio);function updateAudio(){audio.pause();const track=state.data.catalog.music.find(m=>m.id===config.music);if(track){audio.src=track.url;audio.hidden=false;}else{audio.removeAttribute('src');audio.hidden=true;}}updateAudio();
            const effects=section(form,'Particles','Combine built-in ambience with your own particle designs. Use up to three effects and 24 particles per world patch.');
            window.ToolboxParticleEditor.ambient(effects,config,touch);
            const preview=section(form,'Preview at game time','This view uses built map artwork, the same lighting, parallax and weather renderers as the game. It does not change the clock or save your edits.');const point={x:Math.floor(scene.x+scene.w/2),y:Math.floor(scene.y+scene.h/2)},position=grid(preview);const x=field(position,'Preview tile X',point,'x',{type:'number',min:0,max:state.data.catalog.width-1,update:()=>loadCrop()}),y=field(position,'Preview tile Y',point,'y',{type:'number',min:0,max:state.data.catalog.height-1,update:()=>loadCrop()});window.MapLocation.fields(x,y,()=>state.data.mapId);
            // Preview-only controls never mark authoring files dirty.
            for(const [input,key]of [[x,'x'],[y,'y']])input.oninput=()=>{point[key]=input.value===''?NaN:Number(input.value);loadCrop();};
            const hourWrap=el('div','',{className:'field'}),hour=el('input','',{id:'atmosphere-hour',type:'range',min:'0',max:'23.99',step:'0.25',value:'12'}),caption=el('output');hourWrap.append(el('label','Preview game hour',{htmlFor:hour.id}),hour,caption);preview.append(hourWrap);const times=el('div','',{className:'world-inline-actions'});for(const[label,value]of [['Day',12],['Dusk',config.dayNight?config.dayNight.dusk+config.dayNight.duskDuration/2:17],['Night',20],['Dawn',config.dayNight?config.dayNight.dawn+config.dayNight.dawnDuration/2:23]])button(times,label,()=>{hour.value=String(value);previewHour=value;});preview.append(times);const clockPlay=el('input','',{type:'checkbox'}),clockLabel=el('label','',{className:'asset-check'});clockLabel.append(clockPlay,document.createTextNode('Animate day/night preview · one game hour per second'));preview.append(clockLabel);
            const canvas=el('canvas','',{width:416,height:416,className:'atmosphere-canvas',role:'img',ariaLabel:'Scene atmosphere preview at selected game time'});preview.append(canvas);const note=el('p','Loading built map artwork…',{className:'field-hint',role:'status'});preview.append(note);let crop,image,requestId=0,debounce;
            function loadCrop(){clearTimeout(debounce);const token=++requestId;crop=null;image=null;terrainKey=null;debounce=setTimeout(async()=>{if(!Number.isInteger(point.x)||!Number.isInteger(point.y)){note.textContent="Enter a valid preview tile.";return;}try{const data=await request('./api/map-preview?'+new URLSearchParams({mapId:state.data.mapId,x:point.x,y:point.y}));if(token!==requestId||!canvas.isConnected)return;crop=data;note.textContent='Built map artwork · 13 × 13 tiles. Lighting, parallax and weather update live.';const next=new Image();next.onload=()=>{if(token===requestId&&canvas.isConnected)image=next;};next.onerror=()=>{if(token===requestId)note.textContent='Tile artwork is unavailable. Showing lighting and particles over a plain map preview.';};const artwork=new URL(data.tileset,location.href);artwork.searchParams.set('v',data.artworkRevision||data.revision);next.src=artwork.href;}catch(error){if(token===requestId)note.textContent=error.message;}},160);}
            atmosphereRecenter=()=>{point.x=Math.floor(scene.x+scene.w/2);point.y=Math.floor(scene.y+scene.h/2);x.value=point.x;y.value=point.y;loadCrop();};
            const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const parallax=window.createSceneParallax(), terrain=document.createElement('canvas');terrain.width=terrain.height=416;
            let terrainKey, previousTime, previewStart, previewHour=Number(hour.value);
            hour.oninput=()=>{previewHour=Number(hour.value);};clockPlay.onchange=()=>{previewHour=Number(hour.value);};
            atmosphereDraw=time=>{
                if(!canvas.isConnected||pane.hidden)return;
                previewStart ??= time;
                if(clockPlay.checked&&previousTime!==undefined&&!reduced){previewHour=(previewHour+(time-previousTime)/1000)%24;hour.value=String(previewHour);}
                previousTime=time;
                const ctx=canvas.getContext('2d'), clock=(clockPlay.checked?previewHour:Number(hour.value))/24*window.WorldTime.duration;
                const light=window.WorldTime.atmosphereLight(config,clock), weatherTime=clock+(reduced?0:time-previewStart);
                const baseScene=state.data.catalog.builtScenes.find(s=>String(s.id)===String(scene.sceneId))||{};
                const outside=config.sceneId==='*'||window.SceneEnvironment.outdoors({...baseScene,...scene});
                const weatherConfig=state.data.weather?(outside?state.data.weather:null):config.weather;
                const daylight=config.cycle?light.daylight:1-config.dayDarkness;
                const forecast=window.SceneEnvironment.forecastForMap(weatherConfig,state.data.mapId);
                const weather=window.SceneWeather.sample(forecast,weatherTime,daylight);
                const view={sceneId:scene.sceneId,cameraX:(point.x-6)*16,cameraY:(point.y-6)*16,scale:2,viewportWidth:208,viewportHeight:208,reducedMotion:reduced};
                const parallaxState={scenes:[{...scene,id:scene.sceneId,...config.parallax}]}, cuts=parallax.terrainCutouts(parallaxState,view);
                const key=JSON.stringify([crop?.revision,point.x,point.y,cuts]);
                if(key!==terrainKey&&crop&&image){
                    terrainKey=key;const tc=terrain.getContext('2d');tc.clearRect(0,0,416,416);tc.imageSmoothingEnabled=false;
                    for(let row=0;row<13;row++)for(let col=0;col<13;col++){
                        const value=crop.tiles[row*13+col];if(value===null)continue;
                        for(const raw of Array.isArray(value)?value:[value]){const id=Number(raw)-1;if(id>=0)tc.drawImage(image,(id%(image.width/crop.tilesize))*crop.tilesize,Math.floor(id/(image.width/crop.tilesize))*crop.tilesize,crop.tilesize,crop.tilesize,col*32,row*32,32,32);}
                    }
                    if(cuts.length){const pixels=tc.getImageData(0,0,416,416),colors=cuts[0].colors;
                        for(let i=0;i<pixels.data.length;i+=4){const x=(i/4%416)/2+view.cameraX,y=Math.floor(i/4/416)/2+view.cameraY;
                            if(x>=scene.x*16&&y>=scene.y*16&&x<(scene.x+scene.w)*16&&y<(scene.y+scene.h)*16&&colors.some(c=>c.every((v,n)=>pixels.data[i+n]===v)))pixels.data[i+3]=0;}
                        tc.putImageData(pixels,0,0);
                    }
                }
                ctx.imageSmoothingEnabled=false;ctx.fillStyle='#dde2e8';ctx.fillRect(0,0,416,416);
                parallax.background(ctx,parallaxState,view);if(crop&&image)ctx.drawImage(terrain,0,0);
                parallax.ground(ctx,parallaxState,view);for(const entry of parallax.entries(parallaxState,view))entry.draw(ctx);
                const rgb=[1,3,5].map(i=>parseInt(light.color.slice(i,i+2),16));ctx.fillStyle='rgba('+rgb.join(',')+','+Math.min(1,light.darkness+weather.darkness)+')';ctx.fillRect(0,0,416,416);
                parallax.foreground(ctx,parallaxState,{...view,lightIntensity:Math.max(0,1-light.darkness-weather.darkness)});
                const elapsed=reduced?0:time/1000;
                for(const effect of config.particles)for(const p of window.WorldParticles.positions(effect.type,Math.min(24,Number(effect.count)||0),elapsed,{x:view.cameraX,y:view.cameraY,scale:2},416,416,effect.design))window.WorldParticles.drawEffect(ctx,p,effect,elapsed,daylight);
                window.SceneWeather.draw(ctx,weather,{...view,bounds:{x:scene.x*16,y:scene.y*16,w:scene.w*16,h:scene.h*16}},weatherTime);
                const minutes = Math.floor(clock / window.WorldTime.duration * 1440);
                const timeLabel = String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
                const phases = {...weather, clear: weather.clearSky, rain: weather.rain - weather.storm, snow: weather.snow - weather.blizzard};
                const conditions = window.SceneEnvironment.types.filter(type => Math.round(phases[type] * 100) > 0)
                    .map(type => type + ' ' + Math.round(phases[type] * 100) + '%');
                caption.textContent = [timeLabel, Math.round((1 - light.darkness) * 100) + '% ambient light', ...conditions]
                    .join(' · ') + (reduced ? ' · motion paused' : '');
            };loadCrop();
        }
        $('.world-search').oninput=renderList;$('.world-save').onclick=save;$('.world-reload').onclick=()=>guard(()=>load($('#'+tool+'-map').value));$('#'+tool+'-map').onchange=e=>{const target=e.target.value;e.target.value=state.data?.mapId||target;guard(()=>load(target));};if(tool==='scenes'){const wrap=el('div','',{className:'field'}),select=el('select','',{id:'scene-template',className:'scene-template'});for(const [id,name]of [['blank','Blank scene'],['forest','Forest'],['camp','Night camp'],['cave','Cave']])select.append(el('option',name,{value:id}));wrap.append(el('label','Starting atmosphere',{htmlFor:'scene-template'}),select);$('.world-new').append(wrap);}
        button($('.world-new'),tool==='mechanisms'?'New mechanism':tool==='events'?'New rule':tool==='dialogues'?'New conversation':'New scene',()=>addEntry());if(tool==='events')button($('.world-new'),'Boss → gate preset',()=>addEntry(true));
        document.addEventListener('toolbox:pane',event=>{if(event.detail===tool)boot();});window.ToolboxNavigation.route(tool,async params=>{
            await boot();
            const open=async()=>{
                if(params.has('map')&&state.data?.mapId!==params.get('map'))await load(params.get('map'));
                if(tool==='mechanisms' && params.has('mechanism') && state.data) {
                    const index=state.data.entries.findIndex(m=>m.id===params.get('mechanism'));
                    if(index>=0){state.selected=index;renderList();renderEditor();}
                }
                if(tool!=='events'||!params.has('interaction')||!state.data)return;
                const action=state.data.catalog.tileActions.find(a=>a.id===params.get('interaction'));
                if(!action){status('Save the interaction, then reload this editor to connect it.',true);return;}
                const stage=action.stages.find(s=>s.id===params.get('stage'));
                const existing=state.data.entries.findIndex(r=>r.when.type==='tile.action'&&r.when.options.action===action.id&&(r.when.options.stage||'')===(stage?.id||''));
                if(existing>=0)state.selected=existing;
                else {
                    state.data.entries.push({id:unique('rule'),name:action.name+' · '+(stage?.name||'used'),enabled:true,
                        when:{type:'tile.action',options:{action:action.id,stage:stage?.id||''}},conditions:[],actions:[{type:'send_notification',options:{message:'Interaction completed.'}}]});
                    state.selected=state.data.entries.length-1;touch();
                }
                renderList();renderEditor();
            };
            if(params.has('map')&&state.data?.mapId!==params.get('map'))guard(open);else await open();
        });if(window.ToolboxNavigation.screen()===tool)boot();
        window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue='';}});
        if(tool==='scenes'){const tick=time=>{atmosphereDraw?.(time);requestAnimationFrame(tick);};requestAnimationFrame(tick);}
    }
    make('mechanisms');make('events');make('dialogues');make('scenes');
})();
