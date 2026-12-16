define(['guide-route'], function (guideRoute) {
    // Describe the next crossing, even when the final objective is several rooms away.
    const crossings = {
        '28,450': 'Leave Oak Hall through the south doors to Stump Square.',
        '86,115': 'Enter Oak Hall through the teal doors in Stump Square.',
        '34,434': 'Climb the upper-right ladder in Oak Hall to the Rookery.',
        '22,434': 'Take the west stair in Oak Hall to the Root Cellar.',
        '85,443': 'Use the well in the Root Cellar to reach the Moleworks.',
        '147,345': 'Use the southeast well in Spore Warrens to reach the Siphon.',
        '83,391': 'Take the east ladder in the Siphon to Trout Run.',
        '144,235': 'Ride the mail chute south of Cob down to Oak Hall.',
        '137,378': 'Climb the north bypass ladder in Trout Run to the Root Cellar.',
        '106,115': 'Board the striped balloon east of the bakery for the Flying Yard.',
        '24,546': 'Take the west balloon back to Stump Square.',
        '158,144': 'Take the copper lift southeast of the inn to Copperroot.'
    };

    function route(game, goal, completed) {
        return guideRoute(game, goal, completed, crossings);
    }

    return {style: 'postmarks', trailName: 'postmarks', endpoint: 'burrwood-hints', route};
});
