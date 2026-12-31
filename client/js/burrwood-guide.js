define(['guide-route'], function (guideRoute) {
    // Describe the next crossing, even when the final objective is several rooms away.
    const toPlumForest = 'Cross the bridge south of the striped balloon. Go southwest. Below the teal portal, walk south between the blossoms.';
    const toSquare = 'Take the path north of the pond back to Stump Square.';
    const crossings = {
        '85,157': toPlumForest, '86,157': toPlumForest, '87,157': toPlumForest,
        '130,913': toSquare, '131,913': toSquare, '132,913': toSquare,
        '33,113': 'Go up the steps into Pike’s Workshop.',
        '28,489': 'Leave Pike’s Workshop by the south door.',
        '39,478': 'Climb down the hatch on the right to the millrace.',
        '50,485': 'Climb the south ladder back to Pike’s Workshop.',
        '50,473': 'Take the lift at the north well to the dock.',
        '19,116': 'Use the hatch beside the waterwheel to return to the millrace.',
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
        '158,144': 'Take the copper lift southeast of the inn to Copperroot.',
        '10,649': 'Ride the lift back to Kingfisher Reach. Follow the road west past the mill.',
        '77,715': 'Take the lift in the southeast corner of the Last Kiln to Lavaland.',
        '10,941': 'Ride the western lift back to the Last Kiln.'
    };

    function route(game, goal, completed) {
        return guideRoute(game, goal, completed, crossings);
    }

    return {style: 'postmarks', trailName: 'postmarks', endpoint: 'burrwood-hints', route};
});
