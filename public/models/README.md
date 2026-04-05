# Custom Asset Drop Zone

You can replace the placeholder art in this prototype with your own exported `.glb` models.

Recommended workflow:

1. Build or paint the models in Blender.
2. Keep pivots centered and facing the positive Z direction.
3. Export to `glTF Binary (.glb)`.
4. Keep textures packed with the model when possible.

Suggested model targets:

- `player-ship-mk1.glb`
- `player-ship-mk2.glb`
- `player-ship-mk3.glb`
- `player-ship-mk4.glb`
- `enemy-ship.glb`
- `crew-gunner.glb`
- `crew-swordsman.glb`
- `crew-deckhand.glb`

Compatibility note:

- The current code still accepts `player-ship.glb` as a fallback for `Mk. 1`, so existing tests do not break while you prepare the four-tier set.

Current note:

The game still uses procedural fallback meshes today, but this folder is the place to drop custom art next. A clean next step is wiring a GLTF loader that checks these filenames first and falls back to the placeholder geometry if a model is missing.
