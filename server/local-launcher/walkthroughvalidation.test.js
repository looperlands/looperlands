const fs = require('fs'), vm = require('vm');

function mount() {
    const nodes = [];
    function element(tag) {
        const node = {tag, append: jest.fn(), addEventListener: jest.fn(), replaceChildren: jest.fn()};
        if (tag === 'form') node.reportValidity = jest.fn(() => true);
        if (tag === 'input') {
            Object.defineProperty(node, 'valueAsNumber', {get: () => Number(node.value)});
            node.validity = {valid: true};
        }
        nodes.push(node);
        return node;
    }
    const window = {MapmakerCanvas:{attach:()=>({set(){}, fit(){}})}};
    vm.runInNewContext(fs.readFileSync(require.resolve('./walkthroughvalidation'),'utf8'), {
        window, document: {createElement: element}, URLSearchParams
    });
    const leg = {path:[{x:1,y:2},{x:2,y:2}]};
    const request = jest.fn(async () => ({legs:[leg,leg]}));
    window.ToolboxWalkthroughValidation.mount(element('div'), {mapId:'main',width:10,height:10}, {
        request, state:{open:true,values:[{X:'1',Y:'2'},{X:'3',Y:'2'},{X:'5',Y:'2'}]}
    });
    const form = nodes.find(node => node.tag === 'form');
    const spot = nodes.find(node => node.id === 'walkthrough-spot-x');
    return {form,spot,request};
}

test.each(['3','3.0','3e0'])('whole-number input %s is serialized as a tile integer', async value => {
    const {form,spot,request} = mount();
    spot.value = value;
    await form.onsubmit({preventDefault(){}});
    const url = new URL(request.mock.calls[0][0], 'https://example.test/local/');
    expect(url.searchParams.get('spotX')).toBe('3');
});

test('native form validation stops invalid coordinates before a request is sent', async () => {
    const {form,spot,request} = mount();
    spot.value = '3.5';
    form.reportValidity.mockReturnValue(false);
    await form.onsubmit({preventDefault(){}});
    expect(request).not.toHaveBeenCalled();
});
