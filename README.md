# yadavsatyender.github.io

Source of [yadavsatyender.github.io](https://yadavsatyender.github.io), the research website of Satyender Yadav (multi-hazard risk in the Indian Himalaya), and of **Hazcade**, an open data platform for hydroclimatic extremes and multi-hazard risk.

Plain HTML, CSS and JavaScript served by GitHub Pages. There is no build step and no framework.

## What is here

| Path | Page |
|---|---|
| `index.html` | Home: research, publications and talks, about, contact |
| `hub.html` | [Hazcade](https://yadavsatyender.github.io/hub.html): Uttarakhand rainfall and river outlook, global hazard pulse, and a searchable catalogue of open datasets |
| `himalaya.html` | [Indian Himalaya](https://yadavsatyender.github.io/himalaya.html): official alerts in force, the river outlook, and a map of past glacial lake outburst floods |
| `hazcade-methods.html` | [How Hazcade works](https://yadavsatyender.github.io/hazcade-methods.html): inclusion criteria, how entries are checked, live-data methods, limits and references |
| `blog.html`, `blog/` | News and stories: one page per post |
| `papers/` | One page per published paper or preprint |
| `privacy.html` | How the site's visitor statistics work, and how to opt out |
| `assets/data/` | Data the pages load, including the Hazcade catalogue (`datasets.json`) |

## Cite Hazcade

Each release of the catalogue is archived on Zenodo:

> Yadav, S. (2026). *Hazcade: a curated catalogue of open data for hydroclimatic extremes and multi-hazard risk* [Data set]. Zenodo. https://doi.org/10.5281/zenodo.25413017

That is the concept DOI: use it for Hazcade in general; it always opens the latest version. In research, cite the version you used: version 1.1 is [10.5281/zenodo.25793120](https://doi.org/10.5281/zenodo.25793120), version 1.0 is [10.5281/zenodo.25413018](https://doi.org/10.5281/zenodo.25413018). When you use a dataset listed in the catalogue, cite its provider as well; each entry gives the citation.

## Suggest a dataset or a correction

Use the [dataset suggestion form](https://github.com/yadavsatyender/yadavsatyender.github.io/issues/new?template=suggest-dataset.yml) or the [correction form](https://github.com/yadavsatyender/yadavsatyender.github.io/issues/new?template=correction.yml). Each suggestion is checked against the provider's own pages, and any citation against Crossref or DataCite, before it is listed. No GitHub account? Use the email link on the [Hazcade page](https://yadavsatyender.github.io/hub.html#suggest).

## Data sources

The live views fetch these sources in your browser when a page opens:

| Source | Used for | Terms |
|---|---|---|
| [Open-Meteo](https://open-meteo.com) (ECMWF, GFS and ICON forecasts) | Rainfall outlook | CC BY 4.0 |
| [GloFAS](https://global-flood.emergency.copernicus.eu) via Open-Meteo's flood API | River-flow outlook | CC BY 4.0 |
| [GDACS](https://www.gdacs.org), [NASA EONET](https://eonet.gsfc.nasa.gov), [USGS](https://earthquake.usgs.gov) | Global hazard pulse | See each provider |
| [BIPAD](https://bipadportal.gov.np/api/), [NVE](https://gis3.nve.no/map/rest/services/Mapservices/SkredHendelser/MapServer/1) | Nepal approved and verified reports, Norway registered release points | See each provider |
| [NWS via IEM](https://mesonet.agron.iastate.edu/request/gis/lsrs.phtml), [IFRC GO](https://go.ifrc.org/) | Screened U.S. landslide reports and separate humanitarian context | See each provider |
| [SACHET](https://sachet.ndma.gov.in) (National Disaster Management Authority, India) | Official alerts on the Himalaya page | See provider |

Files kept in `assets/data/`:

| File | Source | Terms |
|---|---|---|
| `glofs.json` | Lützow, Veh and Korup, GLOF Database v4.2 (location and year only) | CC BY 4.0 |
| `river-basins.json` | Derived from HydroSHEDS / HydroBASINS | HydroSHEDS licence; the copyright notice is in the file |
| `river-climate.json` | Derived from GloFAS reanalysis via Open-Meteo, 1997–2025 | CC BY 4.0 |
| `countries-110m.json`, `land-path.txt`, `himalaya-rivers.json` | Natural Earth | Public domain |

## Libraries

Kept in `assets/`: [globe.gl](https://github.com/vasturiano/globe.gl) and three.js (MIT), [topojson-client](https://github.com/topojson/topojson-client) (ISC), [marked](https://github.com/markedjs/marked) (MIT), [web-vitals](https://github.com/GoogleChrome/web-vitals) (Apache 2.0). Fonts: Archivo and Source Serif 4 from Google Fonts (SIL Open Font License).

## Privacy

The site counts visits without cookies and without third-party trackers. [How it works, and how to opt out](https://yadavsatyender.github.io/privacy.html).

## Reuse

The Hazcade catalogue (`assets/data/datasets.json`) is released under CC BY 4.0, as on Zenodo. Third-party data and libraries keep their own terms, listed above. All other text, photos and design are © Satyender Yadav; please ask before reusing them.

## Contact

[yadavsatyender.github.io](https://yadavsatyender.github.io/#contact) · [ORCID 0009-0008-9498-3699](https://orcid.org/0009-0008-9498-3699)

## Landslide coverage
Run `node --test tests/landslides.test.cjs` to check source filters and missing-data behavior.
The Indian report search uses a dated bibliographic snapshot. Run `python3 scripts/index-gsi.py` to regenerate it from GSI, review changed entries and check PDF links. Bump the data URL version in `assets/gsi.js` and its script version in `himalaya.html` when publishing changes. Neither the report index nor the curated locality example feeds the 30-day point count.
