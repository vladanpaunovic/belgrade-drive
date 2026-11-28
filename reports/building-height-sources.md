# Belgrade building-height source audit

Keep the current height fallback. Both tested 3D-GloBFP releases increased the mean absolute error from **4.60 m to 9.08 m** on 346 held-out buildings with mapped floor counts. Adding 3D-GloBFP to a stronger apartment fallback did not improve its mean error. The Copernicus Belgrade raster requires authenticated download and remains unevaluated.

## Held-out results

| Reference and candidate | Buildings | Map tiles | Current fallback MAE | Candidate MAE | Current fallback RMSE | Candidate RMSE |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Mapped floors, raw 3D-GloBFP | 346 | 38 | 4.60 m | 9.08 m | 6.65 m | 14.24 m |
| Mapped heights in metres, raw 3D-GloBFP | 7 | 5 | 3.86 m | 8.96 m | 4.49 m | 12.86 m |
| Mapped floors, bounded 3D-GloBFP blend | 346 | 38 | 4.60 m | 5.98 m | 6.65 m | 8.03 m |
| Mapped floors, apartment fallback plus 6 m | 90 | 15 | 8.31 m | 5.56 m | 10.84 m | 7.55 m |
| Same apartments, apartment fallback plus bounded 3D-GloBFP | 90 | 15 | 8.31 m | 5.60 m | 10.84 m | 7.30 m |

- On the floor-count sample, the raw source increased errors greater than 15 m from 11 to 63. The mean error increase was 4.47 m, with a tile-bootstrap 95% interval of 2.37–7.83 m. Restricting raw estimates to 3–50 m still increased mean error from 4.57 m to 7.94 m on 335 buildings.
- The apartment blend was selected using 229 development buildings. On the held-out apartments, its mean error improvement over the 6 m lift was −0.04 m, with a tile-bootstrap 95% interval of −0.59 to +0.69 m. The add-on source therefore has no demonstrated benefit on mean absolute error. The seven explicit height references contained no eligible apartment example.
- Among 345,604 streamed buildings, 321,003 had neither a `height` nor a `building:levels` tag. The newer release produced 22,294 high-overlap unambiguous matches to these untagged buildings across 619 of 1,539 tiles. That is 6.9% of untagged buildings or 10.2% of the 217,505 eligible untagged footprints. The apartment rule could have reached 1,325 footprints across 103 tiles.
- Floor counts converted to metres are a proxy. Mapped buildings are concentrated in denser districts, and the paper documents OSM-derived reference input via ONEGEO. The tile split holds out buildings from this audit's tuning. Independence from the source model's original training is unknown. [Source paper](https://doi.org/10.5194/essd-16-5357-2024).

## Sources and access

| Source | Belgrade files and access |
| --- | --- |
| Copernicus Urban Atlas Building Block Height 2021 | CDSE catalogue ID `b5b4338e-8bd5-408f-98da-0b047d9bf28b`, product `CLMS_UA_BBH_S2021_R10m_RS001L1_BEOGRAD_03035_V02_R05_20260226`. The direct OData download returned HTTP 401 without a token. [Product](https://land.copernicus.eu/en/products/urban-atlas/building-height-2021) · [EEA access details](https://sdi.eea.europa.eu/catalogue/datahub/api/records/c5215520-98e9-4035-be56-d28156cd4dcd?language=eng). |
| Che et al., 3D-GloBFP 2020 Europe | Serbia shapefile components from the public Serbia, Slovakia, Slovenia, Spain, Sweden and Switzerland archive. CC BY 4.0. [Zenodo record and checksums](https://zenodo.org/api/records/11391077). |
| Che et al., 3D-GloBFP 2020 tiled release | Part IV v5, grids 984, 1189, 971 and 1167. CC BY 4.0, public ZIP downloads. Verified published MD5 for all four. All 23,211 accepted way matches common to the two releases had the same heights within 0.000001 m. The older release supplied four extra untagged matches. Both releases had identical held-out scores. [Version and file checksums](https://api.figshare.com/v2/articles/28889813/versions/5). |
| Microsoft Global ML Building Footprints | Checked the six Serbia level-9 tiles covering the playable extent from the 2026-11-12 index. All 1,580,523 records lacked a positive height. [Release and licence](https://github.com/microsoft/GlobalMLBuildingFootprints#readme). |

## Reproduction

1. Use importer revision `7b79007`, boundary relation 1677007, and the Geofabrik Serbia PBF at sequence 4983 (2026-11-26 21:21:01 UTC, SHA-256 `562bc00248898ea5a4a914109a41d5e09d7f8439349cf91a86dfaa3295e432ce`). Record each building accepted by the normal scenery import, including its OSM way ID, raw projected footprint, packed footprint, owner tile, area and tags. All 345,604 packed footprints and original heights matched the checked-in assets in tile order.
2. Read source shapes and the `Height` column in WGS84 within `lonlat(-38200, 61800)` to `lonlat(31360, -31200)`. Project with `scripts/city_projection.py`. Index valid source polygons with area at least 50 m². Skip invalid target polygons, targets under 75 m² by the importer's packed area, garage/shed/kiosk/roof/service/carport/hut types, ways in the landmark catalogues or Ušće models, and any shape intersecting the Stari Grad bounds buffered by 165 m. Exclude ways tagged `building:part`, `min_height`, `building:height`, `building:min_level`, `roof:height` or `roof:levels`.
3. Require polygon intersection over union of 0.75 or higher. Reject matches if another source polygon covers at least 25% of the target or the same source polygon qualifies for another eligible OSM way. Keep only finite source estimates.
4. Hold out owner tiles whose first byte of SHA-256 of the UTF-8 tile key `i_j`, modulo 3, is zero. Score numeric positive metre tags from 3 to 100 m and, separately, integer floor counts from 1 to 32 on buildings without a `height` value. The floor proxy is `3 × floors + 0.9 m`. Compute the baseline with the importer's exact area and building-type height fallback with the reference tags hidden. Bootstrap 10,000 samples of owner tiles with replacement using NumPy RNG seed 4189.
5. The general blend adds 75% of the source-minus-fallback difference, limited to [−6, +12] m. The apartment comparison uses only `building=apartments`, a flat or untagged roof shape, area below 1,600 m², source values from 3 to 80 m, and no `historic`, `heritage`, `wikipedia` or `wikidata` tags. Its blend starts at fallback plus 6 m and adds one-third of the difference from that value to the source, limited to [−3, +6] m. Round blended predictions to 0.1 m.

The 100 existing tests passed and the production build succeeded. This audit introduces no gameplay or tile changes.
