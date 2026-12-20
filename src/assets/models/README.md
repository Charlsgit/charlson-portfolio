# Character model

Save the Blender export here as `character.glb`. The site picks it up automatically
and stops using the placeholder. Delete the file to get the placeholder back.

## In Blender

1. **Pose the character sitting**, with hands forward at desk height. Either pose the
   armature directly or add an animation with "sit" or "typing" in its name.
2. Face the character along **-Y** (the Front view, numpad 1).
3. Use real-world scale. A seated adult is about 1.3 m tall, measured from the floor.
4. Select the mesh and armature, then **Object > Apply > Rotation & Scale**.
5. Export with **File > Export > glTF 2.0**, format **glTF Binary (.glb)**.

The hip bone is placed on the chair automatically when its name contains `hips` or
`pelvis`, or is Rigify's `spine`. If there is no such bone, put the model's origin on
the floor directly below the hips.

## Keep it light

Targets for an NVIDIA MX110 with 8 GB RAM:

| Item | Target |
| --- | --- |
| Triangles | 30,000 or fewer |
| Textures | 1024 px, or 2048 px for the face only |
| Materials | 5 or fewer |
| File size | under 10 MB |

Draco compression in the export dialog is supported, and decodes locally.

## Reference measurements

| Point | Position in metres |
| --- | --- |
| Seat height | 0.48 |
| Desk height | 0.74 |
| Keyboard, in front of the hips | about 0.6 |

To adjust the fit, edit `offset`, `scale` or `rotationY` in `src/config/character.ts`.
If the export has its own chair, set `showChair` to `false` there.
