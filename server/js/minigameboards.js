const {games: midwayGames} = require('../../shared/js/midway');
const {songs, scoreBoard} = require('../../shared/js/piano');
const {maxBoardScore} = require('../../shared/js/piano-difficulty');
const ryePie = require('../../shared/js/rye-pie');

const highPostBoard = 'highpost.long-table-v1';
const highPostRanked = (process.env.HIGH_POST_RANKED_ENABLED || '1') === '1';
const bowlingBoard = 'bowling.tenpin-solo-v1';

const boards = new Map([
    ['luckyfunkz.best-multiplier', {name: 'LuckyFUNKZ', metric: 'Best payout multiplier', unit: '×', scale: 1000, direction: 'desc', source: 'server', min: 0, max: 42069000}],
    ['jackace.win-streak', {name: 'JackAce', metric: 'Longest winning streak', unit: 'wins', direction: 'desc', source: 'server', min: 1}],
    ['turtlesurfer.precision', {name: 'Turtle Surfer', metric: 'Best precision score in one ride', unit: 'points', direction: 'desc', source: 'server', min: 100}],
    ['turtlesurfer.gates', {name: 'Turtle Surfer · Classic', metric: 'Most gates cleared in one ride (archive)', unit: 'gates', singularUnit: 'gate', direction: 'desc', source: 'server', min: 1}],
    ['ufochase.classic', {name: 'Duckville UFO Chase', metric: 'Highest score in one chase', unit: 'points', direction: 'desc', source: 'client', min: 0}],
    ['spaceowls.classic', {name: 'Space Owls', metric: 'Classic highscore', unit: 'points', direction: 'desc', source: 'client', min: 0}],
    ['darts.nexus-nine', {name: 'Nexus Darts · Nexus Nine', metric: 'Best nine-dart card', unit: 'points', direction: 'desc', source: 'server', min: 0, max: 501}],
    [bowlingBoard, {name: 'Nexus Bowling', metric: 'Best solo ten-frame game', unit: 'points', direction: 'desc', source: 'server', min: 0, max: 300}],
    ...(highPostRanked ? [[highPostBoard, {name: 'High Post', metric: 'Highest card value in one completed two-player game',
        unit: 'points', direction: 'desc', source: 'server', min: 0, max: 446}]] : []),
    ...ryePie.levels.map((_, index) =>
        [ryePie.scoreBoard(index + 1), {name: 'A Fair Slice · Pie ' + (index + 1),
            metric: 'Best serving · even slices, fulfilled wishes and fewer cuts',
            unit: 'points', direction: 'desc', source: 'server', min: 0, max: ryePie.maxScore}]),
    ...[['solo', 'Solo', 15], ['cpu', 'vs CPU', 8], ['duel', 'Two players', 8]].map(([mode, label, max]) =>
        ['pocketpool.' + mode, {name: 'Pocket Pool · ' + label, metric: 'Most balls pocketed in one uninterrupted turn',
            unit: 'balls', singularUnit: 'ball', direction: 'desc', source: 'client', min: 1, max}]),
    ...Object.entries(midwayGames).map(([id, {name, rules}]) =>
        [id, {name, metric: 'Highest score in one round', unit: 'points', direction: 'desc', source: 'replay', min: 0, max: rules.maxScore}]),
    ...[['dragonforge', 'Dragonforge'], ['lunaria-orbit', 'Lunaria Orbit'], ['nexus-undertow', 'Nexus Undertow']].map(([table, name]) =>
        ['pinball.' + table, {name, metric: 'Highest score in one pinball game', unit: 'points', direction: 'desc', source: 'replay', min: 0}]),
    ...Array.from(songs.entries()).filter(([, song]) => song).map(([index, song]) =>
        [scoreBoard(index), {name: 'Nexus Grand · ' + song.title, metric: 'Best performance · timing, holds and streaks',
            unit: 'points', direction: 'desc', source: 'server', min: 1,
            max: maxBoardScore(song)}]),
    ['penguinglide.fewest-moves', {name: 'Penguin Glide', metric: 'Fewest moves · all 13 mazes', unit: 'moves', direction: 'asc', source: 'client', min: 149}]
]);

function acceptsScore(board, value) {
    return !!board && Number.isSafeInteger(value) && value >= board.min && value <= (board.max ?? Number.MAX_SAFE_INTEGER);
}

function acceptsScoreDifficulty(boardId, board, difficulty) {
    return difficulty === undefined || (board?.direction === 'desc' &&
        /^piano[.]song-(?:0|[1-9][0-9]*)-v1$/.test(boardId) && ['beginner', 'normal', 'expert'].includes(difficulty));
}

module.exports = {boards, bowlingBoard, highPostBoard, acceptsScore, acceptsScoreDifficulty};
