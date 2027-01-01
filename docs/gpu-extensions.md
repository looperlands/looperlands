# GPU extensions

Register a trusted worker module with the existing renderer extension API. Map data can select approved effects and supply serializable settings. Only application code selects modules and shaders.

An extension keeps its standard layer and draw or entries callback for the original renderer. An optional `webgpu` object takes over that callback on native frames when its ID has data. Extensions run in registration order. A module uses the active device and encoder. It must end its own passes and leave submission and presentation to the renderer.

| Callback | Timing |
| --- | --- |
| `create(gpu)` | Return device resources or CPU state once per active effect and scene. |
| `prepare(state, frame, packet, inputs, data)` | After terrain. Queue actors and populate fields for subsequent passes. |
| `beforeLight(…)` | After actor batches. Encode geometry or compute work before lighting. |
| `afterLight(…)` | Visible material textures are now available. Update fields before surface shading. |
| `composite(…, source, target)` | Read the lit world, write a full frame and return true to swap textures. Returning false leaves the source in place. UI and labels are drawn later. |
| `destroy(state)` | Release owned resources on deactivation, scene or map change, renderer fallback or device loss. |

Use `frame.graphics` or `view.graphics` for the active backend, quality, ambience and reduced motion. Keep world coordinates in art pixels. Allocate size-dependent textures lazily and replace them on resize. The renderer owns the shared composite target.

A synchronous hook failure disables its native implementation for the current scene and restores its fallback. A device validation failure can still invalidate a command buffer, so test new shaders before enabling them.
