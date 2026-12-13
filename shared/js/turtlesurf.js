(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    const lane = 3.2, missLimit = 4;
    const sections = [
        {name:'Pier slalom', offsets:[0, -.8, 1.1, -1.25, .6, 1.4, -1.45, .2], width:1.28},
        {name:'Shark grounds', offsets:[-1.6, 1.65, .45, -1.75, 1.35, -1.2, -1.8, 1.7, -.5, 1.4], width:1.02},
        {name:'Home sprint', offsets:[1.65, -1.75, .7, -1.6, 1.8, -.65, -1.85, 1.6, -1.55, .4, 1.8, -1.8, 0], width:.82}
    ];
    // Control points in tiles relative to the empty berth at (39,277).
    const bends = [[0,0],[32,5],[67,21],[105,9],[112,33],[78,51],[42,37],[7,55],
        [-7,80],[4,99],[-14,101],[-23,72],[1,43],[45,27],[20,12],[-12,16],[-16,6]];
    function spline(a,b,c,d,t) {
        return b + .5*t*((c-a) + t*((2*a-5*b+4*c-d) + t*(3*b-a-3*c+d)));
    }
    // Sample by distance so a long straight and a hairpin carry the same entry speed.
    const path = [{x:0,y:0,distance:0}];
    const bend = index => bends[(index+bends.length)%bends.length];
    for (let i=0; i<bends.length; i++) {
        const [a,b,c,d] = [-1,0,1,2].map(n => bend(i+n));
        for (let j=1; j<=32; j++) {
            const t=j/32, x=spline(a[0],b[0],c[0],d[0],t), y=spline(a[1],b[1],c[1],d[1],t);
            const prev=path[path.length-1];
            path.push({x,y,distance:prev.distance+Math.hypot(x-prev.x,y-prev.y)});
        }
    }
    const length = path[path.length-1].distance, duration = 96;
    function lapSpeed(lap) {
        return Math.min(3.2, .82 + .48*(lap-1));
    }
    function clockRate(lap) {
        return (lapSpeed(lap) + lapSpeed(lap+1))/2;
    }
    function frame(start, seconds, lap = 1) {
        const t = Math.max(0,Math.min(1,seconds/duration));
        const entry = lapSpeed(lap), gain = lapSpeed(lap+1)-entry;
        const distance = length * t * (entry+gain*t/2) / clockRate(lap);
        let low=1, high=path.length-1;
        while (low<high) {
            const mid=(low+high)>>>1;
            if (path[mid].distance<distance) low=mid+1;
            else high=mid;
        }
        const a=path[low-1], b=path[low], interval=b.distance-a.distance;
        const dx=(b.x-a.x)/interval, dy=(b.y-a.y)/interval;
        return {x:start.x+a.x+dx*(distance-a.distance), y:start.y+a.y+dy*(distance-a.distance),
            dx,dy, speed:length*(entry+gain*t)/duration, lane:lane*Math.min(1,distance/10,(length-distance)/10)};
    }
    function position(f, offset) {
        return {x:f.x-f.dy*offset,y:f.y+f.dx*offset};
    }
    const marks=[];
    const sectionDuration = duration / sections.length;
    sections.forEach((section,index) => {
        section.offsets.forEach((offset,i) => {
            const seconds=sectionDuration * (index + (i+1)/(section.offsets.length+1));
            marks.push({seconds,offset,width:section.width,section:section.name});
        });
    });
    function gateWidth(mark, lap) {
        return mark.width / (1 + .20*(lap-1));
    }
    function gates(start, lap = 1) {
        return marks.map(mark => {
            const f=frame(start,mark.seconds,lap), width=gateWidth(mark,lap);
            return {...mark,width, left:position(f,mark.offset-width), right:position(f,mark.offset+width)};
        });
    }
    function pointsForCrossing(distance, halfWidth) {
        if (distance > halfWidth) return 0;
        return 100 + Math.round(50 * (1 - distance / halfWidth));
    }
    function create(start) {
        return {start,...start,lap:1,seconds:-3,roll:0,lean:0,edge:0,passed:0,cleared:0,score:0,gatePoints:0,misses:0,phase:'riding'};
    }
    function advance(run, dt) {
        if (run.phase !== 'riding') return;
        if (run.seconds < 0) {
            // Keep the launch countdown in real seconds, separate from ride speed.
            const countdown = Math.min(dt, -run.seconds);
            run.seconds += countdown;
            dt -= countdown;
            if (dt <= 0) return;
        }
        const previous=run.seconds;
        const rate=clockRate(run.lap);
        run.seconds=previous+dt*rate;
        const t=run.seconds, progress=run.lap-1+t/duration;
        const swell=(.55+.60*Math.min(4,progress))*Math.sin(.86*t+.004*t*t) + (.15+.20*Math.min(4,progress))*Math.sin(2.15*t);
        const beforeRoll=run.roll;
        run.roll=Math.max(-1,Math.min(1,beforeRoll+dt*(swell+run.lean*1.95-.17*beforeRoll)));
        run.edge=Math.abs(run.roll)>=.9 ? run.edge+dt : 0;
        const f=frame(run.start,t,run.lap);
        Object.assign(run,position(f,run.roll*f.lane));
        if (run.edge>=Math.max(.32,.95-.30*progress)) { run.phase='wipeout'; return; }
        const mark=marks[run.passed];
        if (mark && t>=mark.seconds) {
            const crossing=(mark.seconds-previous)/(dt*rate);
            const crossingRoll=beforeRoll+(run.roll-beforeRoll)*crossing;
            const distance=Math.abs(crossingRoll*lane-mark.offset);
            run.gatePoints=pointsForCrossing(distance,gateWidth(mark,run.lap));
            run.clean=run.gatePoints>0;
            run.score+=run.gatePoints;
            run.misses=run.clean ? 0 : run.misses+1;
            if (run.clean) run.cleared++;
            run.passed++;
            if (run.misses===missLimit) { run.phase='missed'; return; }
        }
        if (t>=duration) {
            run.seconds=(t-duration)*clockRate(run.lap+1)/rate;
            run.lap++;
            run.passed=0;
        }
    }
    function launch(trigger) {
        return {x: trigger.x + (trigger.w ?? trigger.width) - 1, y: trigger.y + 3};
    }
    return {duration,lane,missLimit,clockRate,gateCount:marks.length,frame,position,gates,create,advance,launch};
}));
