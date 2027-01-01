const fs = require('fs');
const vm = require('vm');

function controls(config, defaults) {
    const window = {SceneEnvironment: require('../../client/js/sceneenvironment')};
    const context = vm.createContext({window, self: window});
    for (const script of ['../../client/js/gpueffects', './environmentbuilder']) {
        vm.runInContext(fs.readFileSync(require.resolve(script), 'utf8'), context);
    }
    const fields = {};
    window.ToolboxEnvironment.renderGpuEffects({}, config, defaults, {
        section: jest.fn(), grid: jest.fn(), touch: jest.fn(),
        field(row, label, model, key, options) {
            fields[label] = {
                value: model[key], inherited: options.choices[0].name,
                select(value) {model[key] = value; options.change();}
            };
        }
    });
    return fields;
}

test('scene switches override individual map defaults without editing inherited data', () => {
    const defaults = {sceneId: '*', atmosphere: {sceneId: '*', gpuEffects: {waves: true, leaves: false}}};
    const scene = {sceneId: 'meadow', atmosphere: {sceneId: 'meadow', cycle: false, music: 'forest'}};
    const map = controls(defaults, defaults);
    expect(map['Water ripples']).toMatchObject({value: 'on', inherited: 'Game default'});
    const form = controls(scene, defaults);
    expect(form['Water ripples']).toMatchObject({value: 'inherit', inherited: 'Inherit · On'});
    expect(form['Falling leaves'].inherited).toBe('Inherit · Off');
    form['Water ripples'].select('off');
    form['Falling leaves'].select('on');
    expect(scene.atmosphere.gpuEffects).toEqual({waves: false, leaves: true});
    const restored = controls(scene, defaults);
    expect(restored['Water ripples'].value).toBe('off');
    restored['Water ripples'].select('inherit');
    expect(scene.atmosphere.gpuEffects).toEqual({leaves: true});
    restored['Falling leaves'].select('inherit');
    expect(scene.atmosphere).toEqual({sceneId: 'meadow', cycle: false, music: 'forest'});
    expect(defaults.atmosphere.gpuEffects).toEqual({waves: true, leaves: false});
});

test('GPU controls work independently of Customize atmosphere', () => {
    const scene = {sceneId: '*', atmosphere: null};
    const form = controls(scene, scene);
    form['Wind'].select('off');
    expect(scene.atmosphere).toEqual({sceneId: '*', gpuEffects: {wind: false}});
    form['Wind'].select('inherit');
    expect(scene.atmosphere).toBeNull();
});
