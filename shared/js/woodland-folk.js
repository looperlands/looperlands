(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    const contract = '0xae29961b083b77dd63f467ef2197f75a3da93f69';

    // Platform sprite keys use the Base contract followed by the token number.
    function isTokenHash(hash) {
        return typeof hash === 'string' && hash.toLowerCase().startsWith(contract + '_');
    }

    return {contract, isTokenHash};
}));
