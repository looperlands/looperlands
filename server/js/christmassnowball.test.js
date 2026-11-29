const {visitChristmasPip} = require('./christmassnowball');

const originalEnvironment = process.env.NODE_ENV;
const pip = 'christmas:pip';
let player, platform, notify;
beforeEach(() => {
    process.env.NODE_ENV = 'production';
    jest.useFakeTimers().setSystemTime(new Date('2026-12-24T12:00:00Z'));
    player = {walletId: 'wallet', mapId: 'duckville'};
    platform = {platformDefined: true, claimChristmasSnowball: jest.fn().mockResolvedValue({status: 'granted'})};
    notify = jest.fn();
});
afterEach(() => {
    process.env.NODE_ENV = originalEnvironment;
    jest.useRealTimers();
    jest.restoreAllMocks();
});

const visit = () => visitChristmasPip(player, pip, platform, notify);

test('a Christmas visitor can receive and renew the snowball without finishing any quest', async () => {
    await Promise.all([visit(), visit()]);
    await visit();
    expect(platform.claimChristmasSnowball).toHaveBeenCalledTimes(1);
    expect(platform.claimChristmasSnowball).toHaveBeenCalledWith('wallet');
    expect(notify).toHaveBeenCalledTimes(1);
    jest.setSystemTime(new Date('2027-12-18T00:00:00Z'));
    await visit();
    expect(platform.claimChristmasSnowball).toHaveBeenCalledTimes(2);
});

test('only the nearby live Christmas Pip triggers real rentals, regardless of preview calendar', async () => {
    player.holidayPreview = {pack: 'christmas'};
    await visit();
    delete player.holidayPreview;
    await visitChristmasPip(player, 'new-year:pip', platform, notify);
    player.mapId = 'main';
    await visit();
    player.mapId = 'duckville';
    process.env.NODE_ENV = 'development';
    await visit();
    process.env.NODE_ENV = 'production';
    jest.setSystemTime(new Date('2026-12-29T00:00:00Z'));
    await visit();
    expect(platform.claimChristmasSnowball).not.toHaveBeenCalled();
});

test('a lost response can be reconciled by revisiting Pip and does not hold up his dialogue', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    platform.claimChristmasSnowball.mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({status: 'already_claimed'});
    await visit();
    await visit();
    expect(platform.claimChristmasSnowball).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(10000);
    await visit();
    expect(platform.claimChristmasSnowball).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls.flat()).toEqual([expect.stringContaining('again'), expect.stringContaining('in your inventory')]);
});
