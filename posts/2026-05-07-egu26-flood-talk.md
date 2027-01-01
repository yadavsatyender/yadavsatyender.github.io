On 7 May 2026 I gave an oral talk at the General Assembly of the European Geosciences Union (EGU), the largest geosciences meeting in Europe, held in Vienna from 3 to 8 May. The talk, from work with my supervisor, Dr Pankaj Kumar, was in the session on advances in flood risk modelling (NH1.4). I presented it online, as a virtual talk streamed into the session room in Vienna.

<figure><img src="posts/img/egu26-1-title.webp" width="800" height="450" decoding="async" alt="Title slide: Quantifying uncertainty in Himalayan flood susceptibility mapping, a comparative analysis of AHP and fuzzy AHP in Rudraprayag District, Uttarakhand, by Satyender Yadav and Pankaj Kumar, with a webcam inset of Satyender and a QR code for the abstract EGU26-20654."><figcaption>The title slide, with my webcam in the corner.</figcaption></figure>

## The question

Where in a mountain district are floods most likely? In the Himalaya that is hard to answer from records alone: gauges are few, flood records are patchy, and rivers respond sharply to steep terrain. Many susceptibility maps there are therefore built from expert judgement: specialists rate how much each factor, such as slope or distance to a river, matters compared with each other. Those ratings are uncertain, but the most common method treats them as exact numbers. My question was whether allowing for that uncertainty changes the map, and whether it makes the map more reliable.

## The study

I worked in Rudraprayag District in Uttarakhand: 1,984 km² of steep valleys, from about 500 to 6,900 m, which is often hit by extreme rain. I combined thirteen factors at 30 m resolution: terrain (elevation, slope, curvature, aspect), water (height above the nearest drainage, a wetness index, drainage density, distance to rivers) and the wider setting (rainfall, geology, land cover, vegetation and distance to roads).

<figure><img src="posts/img/egu26-2-study-area.webp" width="800" height="450" loading="lazy" decoding="async" alt="Slide: study area, Rudraprayag District, Uttarakhand, with an elevation map and four facts: 1984 square kilometres, 30 metre DEM resolution, 13 conditioning factors, elevation range about 500 to 6900 metres."><figcaption>The study area.</figcaption></figure>

I weighted the factors two ways. The first, the analytic hierarchy process (AHP), turns each expert comparison into a single fixed number. The second, its fuzzy version, gives each comparison a range instead, so the uncertainty in the judgement carries through to the weights. Slope stayed the strongest control under both. With the uncertainty allowed for, though, its dominance eased, and subtler terrain factors such as curvature and aspect gained some weight.

<figure><img src="posts/img/egu26-3-maps.webp" width="800" height="450" loading="lazy" decoding="async" alt="Slide: two flood susceptibility maps of Rudraprayag District side by side, AHP and fuzzy AHP, both showing the highest classes in red along the river valleys."><figcaption>The two maps. Both place the highest susceptibility along the valley floors.</figcaption></figure>

## What I found

I checked both maps against an independent record of past floods mapped from satellite data in Google Earth Engine. The fuzzy version matched it better: an area under the curve of 0.837, against 0.806 for the standard method.

<figure><img src="posts/img/egu26-4-validation.webp" width="800" height="450" loading="lazy" decoding="async" alt="Slide: validation by ROC curve. Fuzzy AHP area under the curve 0.837, AHP 0.806, a gain of 3.1 percent, validated against an independent flood inventory from Google Earth Engine."><figcaption>Validation against the flood record.</figcaption></figure>

The gain is modest, and it comes from one district and one flood record, so it needs testing elsewhere before it can be called general. But the direction is useful. Where judgement-based weighting cannot be avoided, as in most of the data-poor Himalaya, treating expert judgements as ranges rather than exact numbers gives maps that are both more honest about their uncertainty and closer to what actually happened. It also differed from my landslide work in Kumaon, which I showed at the [Roorkee Water Conclave](blog/rwc2026-roorkee.html): there the two methods were almost level.

<figure><img src="posts/img/egu26-5-thank-you.webp" width="800" height="500" loading="lazy" decoding="async" alt="Closing slide: Thank you, questions and discussion welcome, with Satyender Yadav's department, email and LinkedIn, a QR code for abstract EGU26-20654, and his webcam inset, shown in the video-call window."><figcaption>The closing slide, as it appeared in the call.</figcaption></figure>

Presenting at EGU was a milestone for me. Even online, listening to the other talks in the session, on flood forecasting, monitoring and recovery from around the world, gave me ideas I am still working through.

The abstract is published by Copernicus: [Quantifying uncertainty in Himalayan flood susceptibility mapping (EGU26-20654)](https://doi.org/10.5194/egusphere-egu26-20654). For open flood data, see the [flood datasets in Hazcade](https://hazcade.org/?topic=flood#catalogue).

## On LinkedIn

<div class="li-embeds"><figure class="li-card" data-li="urn:li:ugcPost:7472907214278746112" data-h="626"><p class="li-who">Satyender Yadav on LinkedIn</p><p class="li-what">My talk at the EGU General Assembly 2026.</p><p class="li-acts"><button type="button" class="btn li-load" data-track="LinkedIn post" data-track-detail="egu26">Show the post here</button><a href="https://www.linkedin.com/feed/update/urn:li:ugcPost:7472907214278746112/">Open on LinkedIn</a></p></figure><p class="li-note">A post is loaded from LinkedIn only when you press its button, and LinkedIn may then set its own cookies. <a href="privacy.html#linkedin">More in the privacy note</a>.</p></div>
