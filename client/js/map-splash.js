define(['mapnames'], function (mapNames) {
    // Some destinations share scenery even when only one has a public name.
    const themes = {
        main: 'town', fhf: 'town', wk: 'town', kbb: 'town', crimsonspace: 'town',
        burrwood: 'burrwood',
        duckville: 'nexus', m88n: 'nexus', m88n2: 'nexus',
        oa: 'looporia', oaoverworld: 'looporia', oadungeon: 'looporia', oacity: 'looporia',
        oainteriors: 'looporia', oatenkai: 'looporia', rl: 'looporia',
        cobsfarm: 'farm', cobsfarmcity: 'farm',
        robits: 'metro', bitcorn: 'metro', MRMlabs: 'metro', shortdestroyers: 'metro',
        relaygate: 'metro', relayfactory: 'metro', relaylabs: 'metro',
        taikotown: 'taiko'
    };

    return function mapSplash(mapId) {
        const valid = typeof mapId === 'string';
        const destination = valid && Object.hasOwn(mapNames, mapId) && mapNames[mapId];
        return {
            theme: valid && Object.hasOwn(themes, mapId) ? themes[mapId] : null,
            message: destination ? 'Traveling to ' + destination + '…' : 'Loading map…'
        };
    };
});
