module.exports = {
    "env": {
        "browser": true,
        "commonjs": true,
        "es2021": true,
        "node": true
    },
    "overrides": [
        {
            "files": ["client/js/**/*.js"],
            "excludedFiles": [
                "**/*.test.js",
                // These painters need display-sized text or direct blending with the lit world.
                "client/js/combat-prototype-worker.js",
                "client/js/piano-audience-worker.js",
                "client/js/burrwood-sunlit-worker.js",
                "client/js/burrwood-webgpu-worker.js",
                "client/js/living-world-worker.js"
            ],
            "rules": {
                "no-restricted-syntax": ["error", {
                    "selector": "Property:matches([key.name='layer'], [key.value='layer'])[value.value='overlay']",
                    "message": "World effects must use the map pixel grid. Use layer 'foreground' for effects above the world. See AGENTS.md."
                }]
            }
        },
        {
            "env": {
                "node": true
            },
            "files": [
                ".eslintrc.{js,cjs}"
            ],
            "parserOptions": {
                "sourceType": "script"
            }
        }
    ],
    "parserOptions": {
        "ecmaVersion": "latest"
    },
    "rules": {
    }
}
