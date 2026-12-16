# Whole-world lighting, canopy rain, and asphalt

This change only updates the 3D renderer. The main game's places, meshes,
characters, cameras, save format, timing, and weather decisions are unchanged.
Three.js high quality adds mesh-local light probes/static material transfer,
the captured street facade/rain catchment atlas, and an independently readable
road shader. Low quality keeps the original materials and does not do any of
this work.

## Ownership

- `RelightHost` mounts the verified local-light modules per physical place.
  It clones active materials and restores the original ones on release, never
  changing cached geometry. The street's decode is guarded by the first frame
  budget and can fall back to original lighting. Existing river and house
  reflectors have not been replaced.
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
- `RoadWeather` keeps transient wetness per physical file, including logical
  street/commerce transitions. Wetness interpolates from world time. A very
  distant imported save with different weather is seeded by the loaded
  weather, not by a previous playthrough's unknown history. For covered
  views neither the simulator nor scene files are modified.

## Scope

| Qualified sites | Protected or not a separate game entrance |
| --- | --- |
| Town street and commerce share `street.glb`; main roads, side roads and return lanes | paving, markings, kerb walls and storefronts are not asphalt receivers |
| School and field via `field.glb`; park and leisure via `park.glb` | school yard, track, plazas, park paths and crossings retain their original materials |
| River vehicle lanes, remote vehicle bridge and ramps | footbridge, river promenade, water |
| Room balcony exterior, cafe exterior, bookstore, supermarket, convenience, cinema window scenery | indoor floors, indoor glass, objects, and anything beyond the authored exterior backdrop |
| No road receiver | classroom, library, canteen, and rooftop |
| Not counted as independent public routes | a district directory node and separately authored inspection-only homes |

See the first real frame's `roadStudy` with the existing `?meter` developer
option. A shader registration alone is not proof a road is visible through one
particular camera: indoor floor and curtain can hide it. No film is added to
pools, sport surfaces, or indoor floors merely to increase a target count.

## Checks

- `node --test tests/road-weather.test.ts`: continuous and accelerated play,
  physical-file sharing, wet → dry decay, same-state reimport, unrelated
  imported save, rewinding.
- `npm run typecheck`, `npm run pack:3d` from normal source with byte-verified
  canonical LFS assets. Only generated original shader texture data (not
  combined release HTML, UI recordings or saves) belongs in this diff.
- In the packaged real game, compare matched clear/rain cases, an actual
  doorway transition, and the strict active WebGL draws in high/low/high.
  The no-asphalt comparison can turn the registry into an empty one in a
  throwaway checkout without modifying this production source. This isolates
  the road effect from the new baseline environment lighting. Inspect actual
  outdoor pixels from the balcony/market window compared with the unchanged
  local floor; default indoor views need not show the street.
- A software timing is an activity and work estimate, not a hardware FPS
  promise. Do not enable the omitted full scenic reflection to produce a
  visual comparison without separately measuring its cost.
