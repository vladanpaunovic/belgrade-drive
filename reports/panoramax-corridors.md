# Panoramax façades in Surčin and Obrenovac

[Unlabeled driving pairs](corridor-frontages-unlabeled.webp) · [Matched driving views with street references](corridor-frontages-matched.webp)

The Vojvođanska survey covers about 780 m between the outermost photographed walls. It adds 24 photographed fronts, nine observations of exterior geometry or color, and one surveyed brick property wall. On Miloša Obrenovića, the photo locations extend across about 190 m of the replay, with two more fronts on Kralja Petra prvog. Obrenovac has ten photographed fronts and eight geometry or color observations. Houses like the shuttered gable, the red house behind the brick wall, and an older shop with an orange awning can now be distinguished at road level. In Obrenovac, the two-storey converted storefront, low grill shop, shuttered dental frontage and neighborhood market are visible during the drive.

The two game columns use the same road positions, stock chase camera at about 2.4 m and fixed daylight. The photo column uses a rectilinear view of the pictured wall from the road capture. The photographs have their own viewing bearings, weather and capture date. The baseline is `5b27e8a`. In the unlabeled sheet, the revised build appears on the right in rows 1, 4, 6, 8 and 10. It appears on the left in rows 2, 3, 5, 7 and 9. Row 6 is the nearby Vojvođanska holdout at 940 m. On that row, 0.146% of pixels in the street band differed by more than eight levels in any RGB channel. The labeled sheet also shows existing Obrenovac heritage photographs staying in place beside the newer frontage captures.

## Source and matching

- BrackoNe captured the two sequences on 27 August 2024. The origin publishes both licensing and producer fields at item level. The [public manifest](../public/data/panoramax-frontages.json) links each wall and the brick boundary to the original photo and an adjacent verification frame. The bake checks native STAC item identity, creator, license, public visibility, FOV, equirectangular projection, capture date, coordinates and heading. It checks the SHA-256 of each texture source. [Surčin sequence](https://panoramax.osm-hr.org/api/collections/4c567b6f-d87a-4ef0-9128-15645fd74e58) · [Obrenovac sequence](https://panoramax.osm-hr.org/api/collections/9ab3f6c6-d700-4885-83ea-14e1747c6319)
- The survey interprets the centers of these images 180° from their published heading. Driving direction, left/right placement and identifiable roof, wall and junction features validate the orientation across adjacent shots. The initial matching required roughly 8.5 m of along-track correction on Vojvođanska. Obrenovac's bend needed lateral camera registration against the mapped street as well. The exact offsets and two frame references per wall are in the [survey recipe](../scripts/corridor-frontage-survey.json).
- Each crop is hand-selected on a rectilinear image aimed at the corresponding half-metre footprint edge. The bake projects its four corners onto that edge's vertical plane, checks the plausible width and lateral error, estimates visible height, and rectifies the selected portion to one atlas cell. The existing wall underneath supplies loading fallback. For occluded plinths the panel ends above the foreground and the renderer continues the measured wall color below. Cases with unclear sightlines use only cautiously estimated exterior heights, roof shapes or colors. Existing mapped heights, roof types, surface finishes and protected photographic buildings take precedence.
- Two neighboring frames give matching rays to the ends of the Surčin brick property wall. The triangulated segment is about 8.4 m long, 2.41 m high, and its centerline is at least 1.8 m beyond the mapped carriageway and path widths. Both client and server use the same surveyed footprint. The proposed gate failed the clearance check where the image measurement crosses a mapped access way, so the access geometry takes precedence. [Brick boundary source](https://panoramax.osm-hr.org/api/collections/4c567b6f-d87a-4ef0-9128-15645fd74e58/items/f32df821-a71b-40ec-b8bc-eb53547d39ed)
- Source limits include approximate camera offsets and heights, footprints with mismatched wall widths, occlusion from parked vehicles, poles, fences and summer foliage, and gaps between the accepted walls. The photos preserve entrances, frontage finishes and the signs visible in 2024. Upper gables, many yards and adjoining walls still use modeled geometry. Streets remain visibly simplified against the camera references.

The atlases and adapted photos in the comparison sheet are CC BY-SA 4.0. Adaptations include equirectangular reprojection, perspective rectification and cropping. The texture bake also adjusts saturation. The comparison sheet's street-reference rows use Surčin frames 315, 270 and 217 and Obrenovac frames 1183, 1198 and 1095. [License](https://creativecommons.org/licenses/by-sa/4.0/) · [Per-item attribution](../public/data/panoramax-frontages.json)

## Reproduce

```sh
PYTHONDONTWRITEBYTECODE=1 uv run scripts/bake-corridor-frontages.py /tmp/panoramax-cache --review /tmp/panoramax-review
npm test
npm run build
```

With either local static build, the benchmark uses muted Chromium. Repeat with `CITY_ROUTE=obrenovac-main` or `obrenovac-petra` and the distances in the comparison sheet.

```sh
CITY_ROUTE=surcin-main SCENERY_DAYLIGHT=1 CLEAN_VIEW=1 CAPTURE_ONLY=1 \
CAPTURE_STOPS=70,220,380,580,745,940 ROUTE_SCREENSHOT=/tmp/surcin.png \
GAME_URL=http://127.0.0.1:4173 CHROME_PATH='/path/to/Chrome' \
node scripts/benchmark-courier.mjs
```

## Verification

The deterministic bake reproduced both atlases and the three generated JSON files byte for byte. `npm test` passed 128 tests, including named worker material packets, valid and distinct footprint edges, CC BY-SA item attribution and client/server collision parity. The production build passed. The two WebP files total 156,856 transfer bytes with about 10.7 MiB per atlas when decoded to RGBA with mipmaps. A tile with photographed walls reuses one mesh and one texture per local atlas. Each corridor loads its own atlas on demand.

Timed passenger replays used Chrome 158 with the Apple M5 Metal renderer at 1440 × 900. Each sample is one run per build. The shader and texture paths use the production build and the viewport stays at the stock driving height.

| Drive | FPS baseline → revised | p99 frame time | Render CPU p95 baseline → revised | Texture transfer on the revised build |
| --- | ---: | ---: | ---: | ---: |
| Vojvođanska · 1,036 m | 60 → 60 | 16.8 ms | 2.2 → 2.0 ms | 103,888 bytes |
| Miloša Obrenovića · 686 m | 60 → 60 | 16.8 ms | 3.4 → 3.5 ms | 52,968 bytes |

Both timed routes had zero frames longer than 50 ms. Each requested one local atlas. A separate 1,425 m Slavija–Vračar replay fetched two city tiles and zero panorama atlases. Gzip level 9 adds 2,554 bytes to the main script and 2,327 bytes to the worker. The runtime makes no request to Panoramax. Mobile rendering and devices with a different GPU remain outside this replay measurement.
