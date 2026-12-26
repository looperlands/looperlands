const bags = [
    {
        id: 'dam', x: 28, y: 119, place: 'Toothmark Dam',
        clue: 'Follow the bank south from the mill wheel to the little wooden landing.'
    },
    {
        id: 'briar', x: 27, y: 12, place: 'Briarberry Covert',
        clue: 'Find the pond in the northwest. Check the berry bush on its eastern shore.'
    },
    {
        id: 'heron', x: 152, y: 14, place: 'The Heron Steps',
        clue: 'At the northern ponds, look under the tree beside the pier that points east.'
    },
    {
        id: 'kite', x: 98, y: 226, place: 'Kite Crossing',
        clue: 'On the southern island, look past the telescope towards the edge of the sky.'
    },
    {
        id: 'crown', x: 133, y: 234, place: 'Crown Post',
        clue: 'Cross to the southernmost island. Search the west side of the tower with the envelope.'
    },
    {
        id: 'spore', x: 141, y: 340, place: 'Spore Warrens',
        clue: 'Take the tunnels southeast. Look between two green caps in the chamber with the carts.'
    },
    {
        id: 'mere', x: 79, y: 515, place: 'Sundew Mere',
        clue: 'On the north shore of the lotus pond, check the grass above the little sloping bridge.'
    },
    {
        id: 'falls', x: 140, y: 532, place: 'Seven Falls',
        clue: 'Skirt the east side of the falls. Look between the rocks and the golden maple.'
    },
    {
        id: 'copper', x: 18, y: 628, place: 'Copperroot',
        clue: 'In the northwest chamber, look for a violet crystal west of the brass wheel.'
    },
    {
        id: 'glow', x: 150, y: 625, place: 'Glowcap Basin',
        clue: 'Follow the northern wall east. Search beside the highest violet mushroom.'
    },
    {
        id: 'quartz', x: 123, y: 683, place: 'Quartz Choir',
        clue: 'Follow the north wall to the middle chamber. Check the gap between the violet spires.'
    },
    {
        id: 'kiln', x: 71, y: 688, place: 'The Last Kiln',
        clue: 'Take the high path in the northeast. Look by the bronze wheel near the red cap.'
    }
];

const tree = {x: 138, y: 248, ...require('../../client/js/couriers-worker').office};

module.exports = {bags, tree};
