define(function () {
    // All three public scenes share one road. Never search through interiors,
    // the Woodland Folk door or the rest of the map for a shorter path.
    const scenes = [3, 4, 5];
    const mallow = {x: 83, y: 118, clue: 'Find Mallow by the teal doors in Stump Square.'};
    const witnesses = {
        pike: {x: 34, y: 116, clue: 'Pike · At Toothmark Dam, ask “Show me the wheel.”'},
        zip: {x: 134, y: 116, clue: 'Zip · By the inn at Kingfisher Reach, ask “Where was the fish?”'}
    };

    return {
        scenes,
        style: 'postmarks',
        objective(journal, map) {
            if (journal.some(q => q.id === 'BURR_SKY')) return null;
            const mail = journal.find(q => q.id === 'BURR_MAIL');
            if (!mail) return mallow;
            if (mail.status === 'COMPLETED') {
                const door = map.getDoorDestination(86, 115);
                if (door?.quest !== 'BURR_MAIL' || door.collection || door.nft || door.triggerId ||
                    door.item || door.level || door.weaponLevel || door.timeRange || door.map || door.http_redirect) return null;
                return {x: 86, y: 115, clue: 'Oak Hall · Take Mallow’s warrant through the teal doors to Sedge.'};
            }
            if (mail.status !== 'IN_PROGRESS') return null;
            if (mail.readyToReport) return {...mallow, clue: 'Return to Mallow · Bring both statements to Stump Square.'};
            // Zip can be interviewed first. Follow the journal, not a local quest counter.
            const next = mail.objectives?.find(step => !step.done);
            return Object.hasOwn(witnesses, next?.id) ? witnesses[next.id] : null;
        }
    };
});
