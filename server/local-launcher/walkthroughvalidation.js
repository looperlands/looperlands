(() => {
    'use strict';
    const el = (tag, text = '', attrs = {}) => Object.assign(document.createElement(tag), {textContent: text, ...attrs});
    const stops = [['start','Start'], ['spot','Photo or quest spot'], ['exit','Exit approach']];

    function mount(parent, report, {request,state}) {
        const {mapId,width,height} = report;
        let map, sequence = 0, selected = 0, links = [];
        const limits = {X:width-1,Y:height-1}, fields = [];
        const panel = el('details','',{className:'analysis-coverage walkthrough-panel',open:state?.open || false});
        const summary = el('summary','Check a play route');
        const instructions = el('p','Pick three walkable tiles on the map or enter coordinates. Use the tile beside the quest object or exit door, not the door itself.',{className:'field-hint'});
        const form = el('form');
        const targets = el('div','',{className:'walkthrough-stops'}), picker = el('select','',{id:'walkthrough-pick'});
        stops.forEach(([key,label],i) => {
            picker.append(el('option',(i+1)+'. '+label,{value:String(i)}));
            const group = el('fieldset'); group.append(el('legend',(i+1)+'. '+label));
            const controls = el('div','',{className:'asset-field-grid'});
            const row = {};
            for (const axis of ['X','Y']) {
                const id = 'walkthrough-'+key+'-'+axis.toLowerCase(), field = el('div','',{className:'field'});
                const input = el('input','',{id,type:'number',min:1,max:limits[axis],step:1,required:true,value:state?.values?.[i]?.[axis] || ''});
                input.oninput = edited;
                field.append(el('label','Tile '+axis,{htmlFor:id}),input);
                controls.append(field);row[axis]=input;
            }
            group.append(controls);targets.append(group);fields.push(row);
        });
        const tools = el('div','',{className:'analysis-toolbar walkthrough-actions'}), choose = el('div','',{className:'field'});
        const submit = el('button','Check route',{type:'submit',className:'primary'});
        const note = el('p','Red tiles show built server collisions. Blue lines show a route; dashed red marks an unconfirmed leg. This does not check quest logic or portal travel.',{className:'field-hint'});
        const status = el('p','',{role:'status'}), results = el('ol','',{className:'walkthrough-results'}), host = el('div');
        choose.append(el('label','Map clicks set',{htmlFor:picker.id}),picker);
        tools.append(choose,submit);
        form.append(targets,tools,status,results);
        panel.append(summary,instructions,form,note,host); parent.append(panel);

        function points() {
            return fields.map(({X,Y}) => X.validity.valid && Y.validity.valid ? {x:Number(X.value),y:Number(Y.value)} : null);
        }
        function overlay() {
            const valid = points();
            map?.set({collisions:'server',links,points:valid.flatMap((p,i) => p ? [{...p,label:String(i+1)}] : []),
                selected:valid[selected] ? valid.slice(0,selected).filter(Boolean).length : -1});
        }
        function edited() {
            sequence++; links=[]; submit.disabled=false;results.replaceChildren();status.textContent='';overlay();
        }
        function frame() {
            const valid = points().filter(Boolean);
            if (!valid.length) return undefined;
            let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
            for (const route of [valid,...links.map(link=>link.path)]) {
                for (const {x,y} of route) {
                    left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x);bottom=Math.max(bottom,y);
                }
            }
            return {x:left-2,y:top-2,width:right-left+5,height:bottom-top+5};
        }
        picker.onchange=()=>{selected=Number(picker.value);overlay();};
        function showMap() {
            if (!panel.open || map) return;
            map=window.MapmakerCanvas.attach(host,mapId,{
                label:'Route waypoints. Drag to pan, scroll to zoom, click to mark the selected stop. Use the coordinate fields for keyboard entry.',
                area:frame,
                onPick:({x,y})=>{
                    if (x<1||y<1) return;
                    fields[selected].X.value=String(x);fields[selected].Y.value=String(y);
                    selected=Math.min(selected+1,2);picker.value=String(selected);edited();
                }
            });
            overlay();
        }
        panel.addEventListener('toggle',showMap);
        showMap();
        form.onsubmit=async event=>{
            event.preventDefault();
            if (!form.reportValidity()) return;
            const token=++sequence, values=new URLSearchParams({mapId});
            stops.forEach(([key],i)=>{for(const axis of ['X','Y'])values.set(key+axis,String(fields[i][axis].valueAsNumber));});
            submit.disabled=true;links=[];results.replaceChildren();status.textContent='Checking both legs…';overlay();
            try {
                const result=await request('./api/map-validation/walkthrough?'+values);
                if (token!==sequence) return;
                const ready=result.legs.every(leg=>!leg.error);
                status.textContent=ready?'Both legs are walkable on the built map.':'The complete walking route could not be confirmed.';
                result.legs.forEach((leg,i)=>{
                    const label=i===0?'Start to spot':'Spot to exit approach';
                    const steps=leg.path.length-1;
                    results.append(el('li',label+': '+(leg.error||steps+(steps===1?' step':' steps')+'.')));
                });
                links=result.legs;overlay();map?.fit(frame());
            } catch (error) {if(token===sequence)status.textContent=error.message;}
            finally {if(token===sequence)submit.disabled=false;}
        };
        return {
            snapshot:()=>({mapId,open:panel.open,values:fields.map(({X,Y})=>({X:X.value,Y:Y.value}))}),
            destroy(){sequence++;map?.destroy();}
        };
    }
    window.ToolboxWalkthroughValidation = {mount};
})();
