# Whole-world lighting, canopy rain, and asphalt

This describes the original **增强光影** prototype. The [current Windows renderer](architecture/life3d.md) uses one town across all three presets; the controls and comparisons below apply only to the prototype.

This change only updates the 3D renderer. The main game's places, meshes,
characters, cameras, save format, timing, and weather decisions are unchanged.
In the 3D observation view, **高清** remains the original default; **流畅**
also retains its original rendering behavior. To opt in, open **镜头与画面 → 画质**
and choose **增强光影**. It uses the same drawing-buffer resolution, antialiasing
and platform-specific HDR capability checks as 高清, but does more rendering
work. It adds local light probes/static material transfer, a captured street
facade/rain catchment atlas, a shared asphalt shader, and the local shop rain.

The selection is a view setting for the current open game, not a save field or
a persistent preference. A fresh opening starts on 高清, including when
opening an old save. Importing a save into an already open game does not
change the selection. Switching to 高清 or 流畅 stops the enhancement on
the next drawn frame; neither original preset preloads enhancement textures.

## Ownership

- `RelightHost` mounts the verified local-light modules per physical place.
  It clones active materials and restores the original ones on release, never
  changing cached geometry. A preheat starts only when enhancement is
  selected. On leaving 增强光影, pending preheats are invalidated, the original
  materials are restored, and the extra textures and shop-rain effect are
  released. The street's decode is guarded by the first-frame budget and can
  fall back to original lighting. Existing river and house reflectors have
  not been replaced.
- `CafeReal` adds the original street building's diffuse light transfer,
  close-range texture and glass response, without a new render pass. A narrow
  existing shop facade and porch receive the warmer light. Newly generated
  scenery, alternate camera rigs, and an experimental live street mirror are
  **not** included. Glass still uses the existing reflection/probe and
  transmission approximation rather than a second render of a hidden room.
- `ShopRain` is a small effect mesh only at the verified street shop; it uses
  the actual awning slope to intercept drops, leaves shelter and creates roof
  flow, drips, floor contact and material moisture. After rain, emissions stop
  first and drip flow and fabric moisture drain separately. Standard rain
  remains active elsewhere. No per-drop physics or new collision polygons.
- `RoadWorld` shares one linear mineral atlas and one material-space shader
  across qualified vehicle road pixels. `road-regions.ts` is the explicit
  audited registry with per-GLB accessor counts and bounds, SHA-256 of the
  frozen validated geometry, and the masks. Unknown geometry leaves the
  original shader and appears in the diagnostic marker. Adding a scene means
  identifying the actual asphalt receiver by mesh, dimensions, normals and
  original vertex colour, not merely by the name of its merged material.
- `RoadWeather` keeps transient wetness per physical file while enhancement
  is active, including across logical street/commerce transitions. Wetness
  interpolates from world time. No wetness history is written to the save.
  Rewinding, leaving the enhanced preset, or reopening the game discards
  its transient state. While the preset stays enabled, reimporting the same
  instant and weather does not restart wetness; a far-ahead imported save
  with different weather is seeded from that save's weather, not from a
  previous playthrough's unknown history. Neither the simulator nor scene
  files are modified.

## Scope

| Qualified sites | Protected or not a separate game entrance |
| --- | --- |
| Town street and commerce share `street.glb`; main roads, side roads and return lanes | paving, markings, kerb walls and storefronts are not asphalt receivers |
| School and field via `field.glb`; park and leisure via `park.glb` | school yard, track, plazas, park paths and crossings retain their original materials |
| River vehicle lanes, remote vehicle bridge and ramps | footbridge, river promenade, water |
| Room balcony exterior, cafe exterior, bookstore, supermarket, convenience, cinema window scenery | indoor floors, indoor glass, objects, and anything beyond the authored exterior backdrop |
| No road receiver | classroom, library, canteen, and rooftop |
| Not counted as independent public routes | a district directory node and separately authored inspection-only homes |

Use the existing `?meter` developer option to inspect the first drawn frame:
`renderQuality` distinguishes `high`, `low` and `enhanced`; `roadStudy` and
`rainShop` report the active enhanced receivers and the local rain where
applicable. A shader registration alone is not proof a road is visible from
one particular camera: indoor floors or curtains can hide it. No film is
added to pools, sport surfaces, or indoor floors merely to increase a target
count.

## Prototype checks

- `node --test tests/road-weather.test.ts`: continuous and accelerated play,
  physical-file sharing, wet → dry decay, same-state reimport, unrelated
  imported save, rewinding.
- Type-check and package the prototype from source with byte-verified
  canonical LFS assets. Only generated original shader texture data (not
  combined release HTML, UI recordings or saves) belongs in this diff.
- In the packaged real game, verify that the two original presets match the
  original game at the same view, and that the new preset matches the full
  enhancement at the same view. Compare matched clear/rain cases and an
  actual doorway transition. Exercise 高清 → 增强光影 → 高清 → 流畅 →
  增强光影, and inspect the first drawn frame after switching back. The
  road sampler should be active on visible eligible road draws in 增强光影,
  and inactive in both original presets. Compare drawing-buffer size and
  antialiasing between 高清 and 增强光影.
- To isolate the material change within the enhanced preset, disable the
  road registry only in a throwaway comparison build. Inspect actual
  outdoor pixels through the balcony/market window versus the unchanged
  local floor; default indoor views need not show the street.
- A software timing is an activity and work estimate, not a hardware FPS
  promise. Do not enable the omitted full scenic reflection to produce a
  visual comparison without separately measuring its cost.
