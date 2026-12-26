// Small, separable pieces for the foreground painter. Each stamp is rasterised once.
self.BurrwoodSkyArt = (() => {
    const palette = {
        d: '#311c39', b: '#9e5337', o: '#e4762d', p: '#fcab46',
        y: '#ffda5c', w: '#fff3b1', h: '#fffcf0', i: '#beecff', s: '#78b6e2', v: '#7764b5',
        n: '#234076', t: '#09695c', g: '#53ac56', l: '#b4e559', r: '#c54346', k: '#ff8b79'
    };
    function stamp(rows, colors = palette) {
        const image = new OffscreenCanvas(Math.max(...rows.map(row => row.length)), rows.length);
        const ctx = image.getContext('2d');
        rows.forEach((row, y) => {
            for (let x = 0; x < row.length; x++) {
                if (row[x] === '.') continue;
                ctx.fillStyle = colors[row[x]];
                ctx.fillRect(x, y, 1, 1);
            }
        });
        return image;
    }

    // Both species use the same wing joints, including the little hindwing.
    const wing = colors => stamp([
        '...ddd.', '.ddhhbd', 'dbswwbd', 'shwbsbd', 'bssbbd.', 'dbbdd..',
        'dbsbbd.', '.dwhbd.', '..dbd..', '...d...'
    ], colors);
    const blue = wing({...palette, d: '#152457', b: '#225af0', s: '#08cdff', w: '#99faff'});
    const copper = wing({...palette, b: '#db5622', s: '#ffae2d'});
    const bloom = stamp([
        '........v........', '....vv.vhv.vv....', '.vv.vhshhhshv.vv.',
        '.vhsihihhhihishv.', '..vhhihwywhihhv..', '...vsiypopyisv...', '....vsiwywisv....',
        'gt...vviiivv...tg', 'tlgtt..tgt..ttglt', '.tgllt.tgt.tllgt.', '...tggttgttggt...', '.....tttgttt.....'
    ]);
    const bud = stamp(['...v.v...', '..viviv..', '..vsssv..', '...vtv...', 'tg..t..gt', '.tggtggt.', '...ttt...']);
    const reed = stamp(['......dbb.', '......dypd', '...dd.dpd.', '..dwydpd..', '...dpdb...', '...dpdb...', '...dpdb.gt', 'tg.dpdbgt.', '.tggpggt..', '...ttt....']);
    const pad = stamp([
        '.....ttttttttt.....', '..tttllgggggllttt..', '.tllgggglggggggglt.', 'tggggggggtgggtttttt',
        'tggggggggggttt..ii.', '.ttgggggggggggt....', 'ii.tttttttttttt.ii.'
    ]);
    const frog = stamp([
        '..ddd...ddd..', '.dlwld.dlwld.', '.dlhdldldhld.', '.dlddlglddld.',
        'dglgglllgglgd', 'dgkkwwwwwkkgd', '.dgwwwwwwwgd.', '.dggwwwgwggd.', 'dlgdgggggdgld', '.dd..ddd..dd.'
    ]);
    const throat = stamp(['.ddddd.', 'drrrrrd', 'dwkkkwd', '.dhwhd.', '..ddd..']);
    const note = stamp(['..dd..', '..dwd.', '..dwwd', '..dwdd', '.ddwd.', 'dwywd.', 'dwyd..', '.dd...']);
    const owlWing = stamp([
        '..........nnnnnnnnn', '.......nnnhhhhhiin.', '.....nnhhhiiihhnn..', '...nnhhhihhhisn....',
        '.nnhihhihhiisnn....', 'nhhhihihhissn......', 'nhihiihissnn.......', 'nihiiissn..........',
        'nsiissnn...........', '.nssnn.............', '..nn...............'
    ]);
    const owl = stamp([
        '...nnnnnnnnn...', '.nnhhhhhhhhhnn.', '.nhhhihiiihhhn.', 'nhhhwwhhhwwhhhn',
        'nhwyydwhwdyywhn', 'nhwyddwpwddywhn', 'niwdddwowdddwin', '.nihwwhowhwhin.',
        '..nihhhihhhin..', '..nhiihhhiihn..', '...nhshihshn...', '...nihhhhhin...',
        '....noonnon....', '.....n...n.....'
    ]);
    const letter = stamp(['ddddddddd', 'dhhhhhhhd', 'dbhhhhhbd', 'dwbrrrbwd', 'dwhhrhhwd', 'ddddddddd']);
    const kingfisher = stamp([
        'dd.....................', 'dpdd......dddd.........', '.dppdd..ddyywwdd.......',
        '..dpooodwwyyypyyd......', '...dsoodyyyooopyyd.....', '...dsoodppppddhhdd.....',
        '....dpsodpppdhddpdd....', '.....dpoonnsdddyyyyd...', '......dpoosnhhhhdddd...',
        '.......dooppwwhd..dd...', '........dooppwhd...dd..', '.........dbppwbd....dd.', '..........ddddd......dd'
    ]);
    const goldWing = stamp([
        '..dd...........', '..dwd.....dd...', '..dwwd..ddyd...', '.dwyydddyypd...',
        '.dywyyyyyyd....', '.dpywyyppd.....', '..dpypoood.....', '..doyopd.......',
        '...ddbd........', '.....d.........'
    ]);
    const fish = stamp(['.nn....n', 'nhhsn.nn', 'nhdhinhn', '.niisnsn', '..nn...n']);
    const moon = stamp(['....iii...', '..ihhh....', '.ihwh.....', '.ihh......', 'ihhw......', 'ihhh.....i',
        'ihhhi...ih', '.ihhhiiih.', '.ihwhhhi..', '..iiiii...']);
    const cup = stamp(['ddddd..', 'dbbbddd', 'dhwhdhd', 'dwwwddd', '.ddd...']);
    return {blue, copper, bloom, bud, reed, pad, frog, throat, note, owlWing, owl, letter, kingfisher, goldWing, fish, moon, cup};
})();
