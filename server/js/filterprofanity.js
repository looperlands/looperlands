const words = require('profane-words');
const allowed = new Set(['cornhole', 'wang', 'rigger']);
const filters = words.filter(word => !allowed.has(word.toLowerCase()))
    .map(word => [new RegExp(`\\b${word}\\b`, 'ig'), '*'.repeat(word.length)]);

module.exports = function filterProfanity(text) {
    for (const [pattern, replacement] of filters) text = text.replace(pattern, replacement);
    return text;
};
