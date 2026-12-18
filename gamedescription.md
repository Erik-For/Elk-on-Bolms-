# Elk on Bolmsö: game description

This is a summary of what the game should be, based on the owner's instructions in the chat where the game was built and on the intent of Erik's pull requests (#1–#3). It is meant to be enough to build a new game that is not identical, but quite similar.

It deliberately leaves out choices made during implementation (engines, numbers, file layouts and so on), unless the owner explicitly chose them.

---

## 1. Core idea

- You are an **elk** running around a 3D world that is a real place.
- **Start:** Bollstad Hjärtstorp 2, Bolmsö, in Lake Bolmen, Småland, Sweden.
  - Pin at about 56.95284 N, 13.71612 E.
  - Google Maps links: https://maps.app.goo.gl/WDjfQkYYszyhBqYp6 and https://maps.app.goo.gl/ronKQDRBkgB8bC518
- It is a **3D game that runs in the browser**, and it **must run on a phone**. Running well on a phone matters more than fancy graphics. (This was later relaxed; see section 4.)
- **Real-world detail:** include as much detail from the real place as possible. Use OpenStreetMap, Google Maps or whatever sources can be found, and later Lantmäteriet (section 3).

## 2. The world

### Size and scale
- The world covers **all of Bolmsö, at real 1:1 scale**. The owner chose 1:1 when asked about scale.

### Real places that must be where they are in reality
- **The church** in the north-west, close to the **ferry**.
- **The bridge** on the east side. On the other side of the bridge is **the village shop**.
- **Bakarebo** in the south.

### Roads
- Roads follow the real roads.
- They must be **continuous**, with no gaps or roads that just stop. For example, the road from Hjärtstorp to the main road must connect.
- **No trees on roads.**

### Buildings
- Real buildings around Bollstad and the start.
- **All the buildings on the island** come from Lantmäteriet's own building outlines (about 1,700 of them): their real positions, sizes, shapes and orientations, and whether each is a house or an outbuilding. A house with an extension (an L or T shape) is built as a main body with wings. They replaced the earlier tracing from Min karta.
- **Heights and roofs** come from Lantmäteriet's laser scanning (Laserdata skog): each building's wall height, roof height and which way the ridge runs, measured for about 1,650 of the buildings. Tall houses get a row of windows on each floor. Where trees hide a roof, the usual roof is kept.
- The family's houses at Bollstad Hjärtstorp keep their colours and look (constitution rule 3), including their heights and roofs; they only moved to their exact real positions. Things placed next to a house (the family's spots, props, villagers) moved with it.
- **Jetties:** the jetties and piers from Lantmäteriet's map are in the game and can be walked on. In the bay below the start house there are three: the long pier where the rowboat is moored, a second pier just north of it, and a jetty further along the shore.

### The road from Hjärtstorp/Haga to the main road
- **From the intersection to the main road** where the tractors pass, trees and other details should **match Google Street View as closely as possible**.
- **What Street View shows (2024):**
  - The road is **narrow asphalt**.
  - At the intersection there is a **stone wall along the field** on the left, with big birches.
  - Then comes **dense birch and other broad-leaved woods close to the road**, with bracken along the verges.
  - Then a stretch with a **spruce plantation on the right**.
  - Then a **farmyard** with big broad-leaved trees.
  - Finally **open pastures with a wire fence** and solitary trees, up to the main road.

### Hjärtsvik, Hjärtstorp and Haga
- The houses and outbuildings around Hjärtsvik, Hjärtstorp and Haga follow a Lantmäteriet map the owner supplied (Min karta).
- **House 2 and house 10 on that map, and the buildings around them, are Falu red.** House 2 is the start house.
- **The old stone wall.** It runs along the road through Hjärtstorp, on the north-east side of the road. It is shown as a blue line on the owner's map, from the bend above Hjärtstorp down towards the junction.
  - It was built about 200 years ago and has grown into a beautiful wall.
  - It is made of rounded stones about 2–5 dm across.
  - It stands about 1 m from the side of the road and follows the road.
  - Flowers and grass grow beside it, and sometimes on top of it.
- **Broad-leaved woods.** The areas the owner circled on the map should be mainly birch and other broad-leaved trees:
  - north of the road loop at Hjärtsvik, either side of the forest track;
  - inside the road bend west of Hjärtstorp.

### Urban, the barn and the tractor
- **The barn by house 10:** at its **northern end** there is a **door that can be opened**, with a **tractor inside that the elk can drive around**.
- **The keys:** to open the door you need the keys. **Urban**, an NPC, has them.
- **Urban:** he hangs around **house 2 and house 10** and **sometimes bikes between them**.

### The family
The people living around the start, as the owner described them. Their exact activities can be improvised from this.

**Family tree**
- **Urban and Lisa** are the parents of **Åsa** and **Gösta**.
- **Åsa** is married to **Oskar**; their sons are **Vidar** and **Jonathan**.
- **Gösta** is the father of **Elin, Alva and Erik**. He is not married to, but lives with, **Yvonne**.
- **The grandchildren are not small kids:** Vidar, Jonathan, Elin, Alva and Erik are almost grown up, around **18 to 22**, and should be adult-sized.

**Where they live**
- **Åsa, Oskar, Vidar and Jonathan** live in the **upper house**: the one further from the lake, up by the barn (house 10). They hang out there.
- **Urban and Lisa** live in the **big house down by the lake** (house 2) and hang out there. They don't do much, except that Urban sometimes bikes up and down.
- **House 2 (the start house) has a terrace** on the lake side, attached to the house, with a **door into the house** and **stairs going up to it from the lake side**.

**What they do**
- **Biking and messy bikes:** people bike up and down between the houses a lot. They leave the bikes carelessly on the ground in front of the houses, so it's a bit of a mess.
- **Oskar** takes his **mountain bike** around the terrain.
- **Åsa** **runs** **all the way up to Perstorp in the north** and back. She runs fast (the owner asked for her running speed to be raised by 50%).
- **Vidar and Jonathan:**
  - fight with **tree swords**;
  - drive around with their **toy tractor**;
  - shoot at a **shooting range with a soft-air gun**.
- **Gösta** hangs around the houses. Sometimes he **takes the boat out** for a while and then comes back.
- **Yvonne** **swims around the small island** outside (the actual island, not the rocks). Sometimes **Gösta swims with her**.
- **Elin, Alva and Erik** mostly hang out with Vidar and Jonathan and do various things:
  - sometimes they **go fishing**;
  - sometimes they **play in the woods** or **bike around**.

**Clothes and speech**
- **Lisa** wears a **red shirt**; **Urban** wears a **green shirt**.
- **Lisa** cares most about her **pelargoner** (geraniums), not so much about roses.
- The family speak **Swedish**. Their lines should sound natural and idiomatic, the way Swedes actually talk, not like sentences literally translated from English.

### The family's cars
- **The access road:** a short access road, about 30 m, runs near house 2, from the road loop up to the forest track going north through Hjärtsvik.
- **Three cars park there**, in the spots the owner marked:
  - a **red Ford**, owned by Åsa and Oskar;
  - an **ocean-race blue Volvo XC90**, owned by Gösta;
  - a **black Kia EV6**, owned by Urban and Lisa.
- **No other cars** should be around these houses: the only parked cars near house 2 and Gärdstorp are the family's three.
- **Driving away:** sometimes, not that often, the owners get into their cars, drive away and later come back.
- **Food shopping:** sometimes **Urban** drives away in the Kia to **buy food at ICA To Go in Tannåker**, and then drives back home.
- **Surf trips:** sometimes they first stop at **house 10**, pick up a **surfboard**, put it on the roof and drive off to **surf in Halmstad** for a few hours.
- **All cars can be rammed by the elk, including the family's cars by the first house.**

### Lake and shore
- Bollstad's shoreline and the small island off the start should look like the satellite view.
- **Four rocks** stick clearly up out of the water in the lake just off the start, as the owner marked on a satellite image:
  - Two further out are small, roundish rocks, at about 56.95392 N, 13.71377 E and 56.95350 N, 13.71320 E.
  - Two closer to the shore are **longer than they are wide**: one at about 56.95314 N, 13.71457 E (running roughly north-north-west), and one at about 56.95316 N, 13.71541 E (running north–south).
- **Inland ponds** stay as ponds at their own level, but **shallow**, not as deep as the lake.

### Realism
- The world should look like reality. When map data is available, follow it very closely.

### Minigame: the Coronet race in the Stockholm archipelago
- In the **small bay north of Hjärtsvik** lies a **Coronet 32 Oceanfarer**, tied up to a **mooring buoy**.
- **Its looks:** it should look good and realistic, matching the owner's boat (CAD model in Fusion, plus a photo):
  - white hull with a dark sheer stripe;
  - pale sage-green deck and cabin top, cream cabin sides with long aluminium-framed windows and white curtains;
  - flybridge with windscreen and canvas, aluminium radar arch with a white dome;
  - stainless rails and bow pulpit, blue-capped fenders, a bow ladder;
  - the name "Cheri".
  - The pattern on the hull in the photo is reflections from the water, not paint.
- **Gösta** sometimes mentions the Coronet 32 lying north of Ängaberget.
- **Boarding:** swim out to it or take the other (rowing) boat to it. Climbing aboard **teleports you to the Stockholm archipelago**.
- **Driving:** you drive the Coronet around using the **twin engine throttles** and the **steering wheel**.
- **Leaning in turns:** the boat leans **into** the turn, as a real planing boat does, not outwards.
- **The traffic separation scheme (trafiksepareringssystem):** out on the open fjärd the course now has to cross the shipping lanes where the **Viking Line ferries** go. A **giant Viking Glory** (and her sister) sails through and can be a bit in the way, so you have to navigate around it. Islands are moved where needed to make room for the lanes.
- **In winter (Christmas) mode the ferry is dressed up as Santa Claus**; otherwise it looks like a normal Viking Line ferry.
- **The race:** a **race track that goes around some islands**, which you are supposed to finish.
- **More action:** the race shouldn't feel empty.
  - **Engines:** both are **diesels that top out at 3,900 rpm**, giving a **top speed of 34 knots**. They **roar** (not too loud), the sound varies with rpm, and a **turbo whir is clearly heard above about 3,000 rpm**.
- **Harder in the middle:** in the middle part of the race (out on the open fjärd) the **chop is bigger and the wind is stronger**, to make it more challenging (later turned up another notch). The start and finish are calmer.
  - **Water:** some **chop** on the water (more chop was asked for), and **wind** that sways the boat.
  - **Obstacles:** something friendly in the water to avoid, nothing violent: e.g. **ducks** (families of ducks) you have to steer around.
- **Lots of other boats** (the owner asked to double them, twice) are out on the water, and their crews **say nice things to you when you pass by**.

### Minigame: Skip-Bo in house 10
- **House 10** is called **Gärdstorp**. It is the house where **Åsa and Oskar** hang out. In the game it is always called Gärdstorp (on the map, in messages and in what people say), never "house 10".
- If you **enter house 10**, you get to play **Skip-Bo** with **Alva and Jonathan**.

### Christmas mode
- A Christmas mode where the elk looks like an illuminated Christmas light sculpture of an elk (from the owner's photo): a cage of gold-painted wire, solid gold antler palms, and covered in warm-white lights. It is a winter night with snow on the ground.

## 3. Map data sources

- **Lantmäteriet** (the Swedish mapping agency): the owner applied for, and got, access through Geotorget. The login is kept as GitHub repository secrets. It is never pasted in chat.
  - Available through the GitHub job: elevation model, land cover (Marktäcke), place names (Ortnamn) and the laser point cloud (Laserdata Nedladdning, skog).
  - Buildings and jetties: the owner downloaded the open vector data for Ljungby kommun from Geotorget; `tools/import_topografi.py` turns it into `assets/lm/island/byggnader.json`.
  - Not available: the surface model from aerial photos (it has a fee), aerial photos and other products. Re-check access when asked.
- **Lantmäteriet's "Min karta" app** can be zoomed in much further than the satellite screenshot. A Min karta screenshot of Bollstad was used for detail. That screenshot is not committed to the public repo; only data derived from it is.
- **OpenStreetMap** for roads, tracks, bridges, the ferry route and points of interest.
- **Owner-supplied Google Maps screenshots**, for reference only.

## 4. Look and feel

- **"More like GTA 6 than Minecraft":** realistic graphics, as realistic as possible while still rendering in a browser.
- **The elk and the people** should look realistic too, not blocky: search the internet for better (free, properly licensed) models.
- **Free assets** (textures and similar) are fetched by a GitHub Actions script. The owner asked for this script.
- A **graphics setting** that phones can turn down.
- **Language:** all text in the game is in **Swedish**: messages, menus, buttons, the HUD, the minigames and everything people say.

### Minigame: picking kantareller at Haganäs
- In the forest at **Haganäs / Haganäs udde** there is a minigame where the objective is to **pick mushrooms (kantareller)**.
- **Lisa, Åsa and the elk** pick in the same area at the same time.
- There are **plenty of kantareller**, but as everyone picks frenetically they **eventually run out**.
- **The winner is the one who picked the most, measured in volume**, so bigger kantareller are better.
- The kantareller **grow in clusters**. It is **fast to pick in the centre of a cluster**, but **slower once the easy ones in the middle are taken**.
- The kantareller **vary in size**; the ones in a cluster are **typically of similar size**.

### Minigame: bird watching with Urban
- If you go onto the **terrace** of the start house and **walk through its door**, you come into a **room filled with cameras, binoculars and bird-watching tubes (spotting scopes)**.
- You can **bring them out on the terrace** and play a minigame where you **compete against Urban in identifying birds through the binoculars**.
- The birds should **look realistically like the real species** (real photographs are fine).
- **Urban's fågelrum is an actual 3D room**: you can't walk, but you can **drag to look around and zoom**, you **see the different pieces of equipment** and can **tap one to choose it** (and tap other things too). It should look **cool and realistic**, and the **camera gear should look very shiny**.

### People feel alive
- People who are standing around should not look stiff: they get small idle animations, like shifting their weight, looking around, waving at the elk and stepping back when it comes too close.

### Tannåker (mainland, over the Bolmsö bridges)
- Tannåker is on the mainland. Where the road from the Bolmsö bridges ends at a T-junction there is a **Qstar gas station and an ICA To Go** shop, modelled after the owner's photos. They stand **along the road from Bolmsö (the stem of the T)**, on the **right-hand side when coming from Bolmsö**, facing that road, just before the junction.

### The ferry to the mainland
- You can **take the ferry (Bolmsöleden) to the mainland in the northwest** (Sunnaryd), and back again.

### Leaving the island
- The elk **can leave Bolmsö** in two ways: **over the bridges** in the east (to Tannåker) and **with the ferry** in the north-west (to Sunnaryd).
- On the mainland the elk can go **as far as the map reaches**.
- Swimming off the island is still not a way out: deep-water currents push the elk back towards the shore.

### Traffic rules
- **Everyone keeps right.** Tractors, cars, bikes, pedestrians and elks all keep to the right when they meet another road user, so nobody passes through anyone else.

## 5. Moving around

### Controls
- **Phone:** touch controls.
- **Desktop:** keyboard and mouse.

### Gaits
These came from options the owner was offered for getting around faster without ruining the sense of distance; the owner chose these two:
- **A steady trot that never tires**, for covering long distances.
- **A gallop that uses a visible stamina bar**, refilled by trotting, walking or resting, and by eating apples.

### Tractors
- **Farmers drive tractors with hay wagons** between the church, the bridge and the shop, and down to Bakarebo in the south, giving faster transport.
- **About 10 tractors.**
- **The elk can jump onto the wagon** and ride along. Getting on must be **easy**.
- Players need help **finding a ride**.

### The boat
- On the shore right below the house where the game starts, a **small wooden boat** is moored. It looks like the owner's photo:
  - light, varnished yellow wood;
  - room for 2–3 people;
  - two oars;
  - a small electric motor at the back.
- When not in use it is **tied to a pole standing in the water**, between the shore and the innermost of the lake rocks.
- **The elk can get into the boat** and either **row** it or **drive it with the electric motor**, and go anywhere on the water.
- It has **no real function in the game**. It is just for fun.

## 6. Map (radar)

- A minimap in the corner. It can be **enlarged**.
- Because the world is large, the big map must be **zoomable** (and pannable) so you can see where the apples are.

## 7. Scores

- A **high score table, shown at the start** of the game.
- Scores are **shared between players and sessions**. Storage options were discussed and the owner chose **Supabase**; the security risks were reviewed and the owner judged the setup "secure enough".
- **A run counts even if you only eat a few apples:** you can stop and save a partial run to get onto the scoreboard.

## 7b. Multiplayer

- Everyone who plays at the same time is on **one shared island**. You see the other players' elks walking, trotting, galloping, swimming and riding the tractor, with each **player's name floating above their elk**.
- You type your elk's name on the start screen. It is the same name the high score table uses. The server trims it to 16 characters and replaces rude names with "Älg", because names must stay kind (constitution rule 8).
- Multiplayer is **on whenever the server can be reached**. If it can't, the start screen shows nothing about it and the game is single player as before.
- Only the elks are shared. **Apples, scores, police, wolves and smashed things stay separate for each player**, so another player can't take your apples or bring the police down on you.
- Other elks show as white dots on the map, with their names on the big map. A note under the bars says how many elks are online. When another elk bellows nearby, you hear and see it; its antler rams show too.
- An elk that is in a minigame (the Coronet race, Skip-Bo or the bird room) is hidden from the others until it comes back.
- **Text chat:** only shown when connected to the multiplayer server (hidden in single player or if the server cannot be reached). Players can open chat with **T / Enter** on desktop or the **Chatt** button on phone and send messages up to 140 characters. Messages are filtered by the server to keep the island kind (constitution rule 8), rendered as plain text, and players can locally mute individual players (silencing both their chat and voice).
- **Experimental proximity voice chat (beta):** opt-in proximity voice chat relayed through the multiplayer server (no peer-to-peer connections and no player IP addresses shared with other players), also only shown when connected to the server. Players join or mute with **V** (or the **Röst (beta)** button in the HUD / Pause menu). Audio is compressed to lightweight 12 kHz IMA-ADPCM frames only while speaking, and the server only forwards voice to opted-in players within 95 m who are not in a minigame (never stored). The outgoing microphone is muted automatically when nobody opted-in is nearby, while in a minigame or end screen, or when game sound is muted. Incoming voices fade smoothly with distance (full volume up to 10 m, fading out by 85 m) with stereo left/right panning, and show a speaker icon next to the talking player's name tag. Headphones are recommended to avoid echo.
- The multiplayer server is a small relay in `server/`, hosted on **Forsum Cloud**. It passes elk positions along (10 times a second), relays kind-filtered chat messages, and forwards binary proximity voice frames strictly between nearby opted-in players.

## 8. Hosting

- **GitHub repo:** `ghosthugger/Elk-on-Bolms-`
- **GitHub Pages:** https://ghosthugger.github.io/Elk-on-Bolms-/
- The **plain link, without any version parameter, must always start the newest version** of the game.

## 9. Gameplay from Erik's pull requests

The intent of Erik's PRs #1–#3, which build on the above. The world size in PR #3 has since been replaced by the owner's 1:1 decision.

### Controls and camera (PR #1)
- On desktop the pointer is locked for mouse look. Esc releases the cursor and pauses.
- Full phone touch controls: joystick, look-drag, and buttons for ram, bellow/call, jump, zoom and pause.
- The camera does not clip through trees or let them vanish.

### Nature (PR #1)
- Rich Swedish nature: spruce, birch and pine; grass, wildflowers, ferns, bushes, mossy boulders, reeds; forest trails ("skogsstigar").
- Swedish buildings, dry-stone walls, a sky with a horizon, and the lake.

### Apples (PR #1)
- Collect apples around the island. The leaderboard counts apples plus the run time.
- There are **30 apples** on the map, and a full run means eating **25** of them (as in Erik's version), so you don't have to find every one.

### Police (PR #1)
- A GTA-style 1–5 star wanted system with Swedish police ("Polis"):
  - Police cars and officers on foot.
  - Off-road rangers with tranquilliser darts.
  - A helicopter with a searchlight at the highest levels.

### Wolves (PR #1)
- Roaming grey wolves as an independent danger.
- They are scared off by antler rams and car alarms.

### Destruction and sound (PR #1)
- Things you can break: mailboxes, fences, signs, crates, parked Volvos.
- Procedural sound effects: hoofsteps, smashes, the elk's bellow, sirens, a helicopter, wolves.

### Peaceful or outlaw play (PR #2)
- Collecting wild apples never brings the police, so the game can be played peacefully.
- Robbing villagers with the bellow or the antler ram is rewarded with bonus apples and a fika cinnamon bun (kanelbulle), which gives a turbo gallop. It also calls the police.
- Taking apples from a yard only causes trouble if a local sees it.
- Small accidental bumps give a "neighbours are watching" warning instead of instant police.
- Villagers jump aside when the elk trots or gallops close past them, but they only call the police if the elk is wanted or has just been up to mischief. Passing people peacefully never brings the police.

### Escaping the police (PR #2)
- Police have vision cones that show on the radar.
- A "Spotted / Evading" countdown, which runs faster in deep forest and in the lake.
- Viking stone ship settings ("skeppsättningar") act as sanctuaries that clear your wanted level. In the game they are always called skeppsättningar, never domarringar.

### Phone fix (PR #2)
- Fast taps must not zoom the page.

### The island and the lake around it (PR #3)
- The whole island, with low-detail mainland shores around Lake Bolmen.
- The bridge (Bolmsöbron), the ferry (Bolmsöleden) with a yellow car ferry, and Bolmsö church.
- *Superseded by the owner:* in PR #3 the elk could not leave the island (roadworks on the bridge, a closed boom gate at the ferry, deep-water currents). Now the bridges and the ferry are open; see "Leaving the island" in section 4. Only the deep-water currents remain.
