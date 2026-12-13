# Building floor exploration

Start with a floor selector in the building details panel. Visitors can browse the rooms and services recorded for each floor and search by room code. Building F is the best first pilot because the launch catalog already has destinations on floors 1, 2 and 3.

## What the data supports

Fanshawe's orientation guide says the first digit of the room number identifies its floor. The rule matches all 23 rooms in the launch catalog. A lookup for `L-5026` yields Building L and floor 5 as an inference. The example still needs a current room listing before it can appear as a destination. [Fanshawe orientation schedule](https://www.fanshawec.ca/students/support/first-year/orientation/orientation-day/schedule)

| Building | Floors with evidence | Evidence and open questions |
| --- | --- | --- |
| A, B, E | 1, 2 | Fanshawe identifies rooms or fixtures on both floors. B's footprint carries a four-level tag, so the current public floor list needs review. [Fanshawe sustainability](https://www.fanshawec.ca/about-fanshawe/corporate-info/sustainability) |
| C | 1 | Fanshawe identifies a first-floor washroom. The full floor count needs review. [Fanshawe sustainability](https://www.fanshawec.ca/about-fanshawe/corporate-info/sustainability) |
| D | 1, 3 | The launch catalog covers floor 1. Fanshawe also identifies the third floor near D3011. [Fanshawe sustainability](https://www.fanshawec.ca/about-fanshawe/corporate-info/sustainability) |
| F, H, T | 1, 2, 3 | The sources show three levels in use. F's footprint carries a four-level tag, so the fourth level's status needs review. [Launch catalog](../data/campus-places.json), [Fanshawe sustainability](https://www.fanshawec.ca/about-fanshawe/corporate-info/sustainability) |
| J and Student Wellness Centre | 1, 2, 3 | The college documents a third floor in the Wellness Centre. Confirm which floors the map should show under J and how the wings connect. [Fanshawe sustainability](https://www.fanshawec.ca/about-fanshawe/corporate-info/sustainability) |
| L and Innovation Village | 1, 2 at Forwell Hall. Five storeys in the addition pictured in the project section. | Forwell Hall uses L room codes. Fanshawe's project report describes the new five-storey structure as the replacement for the original SUB and says the upper three floors were planned as shell space. Confirm the current L and SUB boundaries and which floors are open to visitors. [Library room listings](https://www.fanshawelibrary.com/iv-spaces/), [Building section](https://sabmagazine.com/wp-content/uploads/2025/07/6-Fanshawe-College-Innovation-Village.pdf#page=10), [Fanshawe project report](https://www.fanshawec.ca/sites/default/files/2022-10/2022%202023%20Strategic%20Plan%20Implementation.pdf#page=13) |
| M | 1, 2, 3 | The college lists M1027, M2027 and M3027. Confirm the current floor list with Facilities. [Fanshawe washroom directory](https://www.fanshawec.ca/sites/default/files/uploads/positivespace/single_user_washrooms.pdf) |
| SC | 1, 2 | The Student Union identifies the Student Centre as a two-storey building with SC1000 on the main floor. [FSU Student Spaces](https://www.fsu.ca/student-spaces) |

For the remaining buildings and any uncertain levels, use current Facilities plans or on-site signage. The faculty guide links to the London Campus floor plans, which require a Fanshawe sign-in. [Lawrence Kinlin School of Business faculty guide](https://ecampusontario.pressbooks.pub/kinlinfacultyguide/chapter/academic-calendars-quick-links-and-campus-maps/)

## Implementation options

| Option | What visitors get | Data needed |
| --- | --- | --- |
| Building floor selector and room search | Open a building, choose a floor and see matching places. A room-code search opens that building and floor when the code matches a catalog entry. | Existing room fields and an explicit list of public floors where verified. |
| Floor-specific indoor maps | See corridors and verified room pins on the selected floor. | Aligned floor plans with room or entrance coordinates for each displayed level. |
| Multi-floor walking directions | Walk to an upper-floor destination via mapped corridors and vertical connections. | Reviewed corridor graphs per floor and stairs, elevators and inter-building links with access details. |

## First release

1. Use the existing `buildingCode`, `roomCode` and `floor` fields for filtering. Give each building an optional explicit list of public floors keyed by building code, with a display label, order and source per entry. This supports a single floor, a basement or a mezzanine without assuming a sequence. Keep the footprint's height and level tags for the existing map extrusion.
2. For buildings with a partial inventory, show the floors represented by catalog rooms as **Floors with listed places**. When a public floor is verified but has no listed places, show **No places listed on this floor**. If both sources are empty, show **Floor information unavailable**. The highest room number gives evidence for that level and leaves the full building inventory open.
3. In `FanMap`, open the building panel from a building selection or a matching room search. Filter the panel's list by building and floor, and render pins only for places with known coordinates. Keep campus-wide search available when a floor is selected. Connect outline keys to building codes explicitly where they differ, for example `student_center` → `SC`.
4. Accept room queries such as `L5026`, `L-5026` and `SC1000`. Look up the normalized code first and use a recorded floor whenever available. For a well-formed code in a recognized building with no catalog match, show an inferred floor and a clear room lookup status. Use explicit mappings for exceptions. Fanshawe, for example, lists `S1017` in Peregrine House, whose map code is `R2`. [Fanshawe sustainability](https://www.fanshawec.ca/about-fanshawe/corporate-info/sustainability)

The pilot can use F1066 for the Library Learning Commons on floor 1, F2010 for Accessibility Services on floor 2 and F3005 for the Test Centre on floor 3. All 25 launch destinations currently lack verified pins, so the room list works independently of the map. The walking router covers the ground floor and routes to reviewed approaches. A future upper-floor route needs verified stairs or elevators, and the floor selector can launch the existing directions to a reviewed building entrance.

[Generated launch locations](../data/launch-locations.geojson) · [Map component](../frontend/components/fan-map.tsx) · [Walking directions](../frontend/components/walking-directions.tsx) · [Building outlines endpoint](../frontend/app/api/building-outlines/route.ts)
