# Stone Age Racer documentary

Keep this log with the project. For each change we keep, record the prompt or relevant excerpt, what shipped, and why. Include the entry in the same commit as the change.

## 01 · The first drive

### Prompts

> ok, lets do a tiny silly game, again.. if you recall the various top down racing games from the 90s.. well.. I want to build one of those. But.. with Flintstone inspired vehicles, more modern graphics and mechanics.. with a micromachines feeling so narrow depth of field.. lets start with one vehicle.. on a flat ground - Im thinking that Three.js is a good "engine" for this and this.. is the reference

The prompt included a two-view illustration of a stone-wheeled racer with a timber frame, bone struts, a spotted canopy, amber headlights, a stone spoiler, and number 23.

> also, through out this project.. keep a small documentary,md updated in the root of the project.. on how we build this, what updates we do and why.. what prompts I used to achieve changes..

> and every change that we keep, is committed to git@github.com:dmelin/stone-age-racer.git (just created that repo so its empty)

### What we built and why

- Built the number 23 buggy from Three.js meshes and hand-drawn canvas textures. The wheels, steering, and body can move independently, and we can revise the silhouette directly in code.
- Started with a flat dirt field so steering and grip are easy to feel. Braking, reversing, and a handbrake drift give the prototype something to play with immediately. Dust and fresh tire marks show when the rear breaks loose.
- Set a high, fixed-angle chase camera to keep the direction of travel readable. A depth-of-field pass follows the buggy and gives the field the shallow focus of a miniature. The toggle makes it easy to compare the two views.
- Set up Vite for local iteration, keyboard and touch controls for driving, and Git so the changes and their prompts travel together.

### Verification

The production build passed. Chrome rendered the opening scene on desktop and a phone-sized viewport. The browser check exercised the tilt-shift toggle, acceleration, steering and drift inputs, reset, and touch acceleration.

## 02 · Blackout while driving

> first bug, game turns black after driving for just a few seconds. ui is intact, but game graphics goes away/pure black. reset fixes it

The tilt-shift pass draws a full-screen quad in clip space. Three.js was still checking whether the quad was visible to the moving chase camera as though it were a world object. Driving away could cull the quad and leave a black frame. Reset moved the chase camera back into range. Disabled frustum culling for the full-screen quad so the pass stays visible anywhere in the field.

## 03 · Dirt loop and wider camera

> ok, now lets give it a little dirt track.. one loop with a few tight corners where we can actually use the drift, still with that micromachines feel, keep the rocks and pebbles scattered, add a fence say 5m outside of the track, all sides

> zoom the camera out, a lot

Added a roughly six-meter-wide dirt loop with a chalk start line and tight bends that give the handbrake room to work. A continuous timber fence surrounds the course about five meters beyond the outside shoulder, with extra room where it spans recessed bends. The buggy can run onto the dirt shoulder before it reaches the fence. The flat terrain keeps its pebbles, rocks, and grass.

Moved the chase camera more than twice as far back to show upcoming corners. Widened the depth-of-field transition for the higher viewpoint so the track stays readable around the buggy while the distance still softens.

## 04 · Longer course, smaller buggy

> lets make the track much longer, and the car smaller. Ratio track and car should be so we can fit 3 cars on the width of the track, with margin

Extended the lap from about 86 m to 156 m while keeping the dirt surface 6.1 m wide. Reduced the buggy to 1.73 m at its widest point. Three would take up about 5.18 m, leaving 0.92 m of shared clearance. Scaled the wheel rotation, dirt effects, and fence clearance with the buggy. The fence follows the extended loop and the chase camera keeps its wide view.

## 05 · Rivals, shoulder speed, and impacts

> add 2 ai drivers, and have speed slow down 5% for each wheel not on the track, so max 20% decrease

> and lets add some physics reactions, bumping into other cars, bounce over rocks, unevenly depending on what wheel hit the rock..

Added two AI rivals with different canopy colors, numbers, and cruising speeds. They follow separate lines around the existing loop and slow into bends. All three cars lose 5% of their driving speed per wheel beyond the dirt shoulder, up to 20%. The penalty is calculated from wheel positions each step, so it clears as the wheels return to the dirt.

Added contact between cars and a spring response at each wheel. A bump pushes the cars apart and knocks the AI off its line briefly. A rock under one wheel lifts that wheel and pitches or rolls the body according to the corner hit. The larger scattered rocks affect the suspension while fine pebbles remain surface detail.

## 06 · Cheaper miniature focus

> notice heave fps drops, probably the DOF constantly recalculating? could we instead use a filter to fake it as the camera is at a fixed position and angle from the player vehicle?

Replaced the depth-based blur with a screen-space filter. It keeps a horizontal band around the chase camera framing sharp and softens the top and bottom of the view. The pass reads color only, with up to five samples per pixel and no multisampled render target. Focus still toggles with F.

Batched the fixed car parts by material to reduce draw calls with three cars on screen. The chassis and each wheel still move independently. In a short 1440 × 900 software-rendered Chrome check, tilt-shift performance went from 2.0 to 4.8 FPS. The figures describe the software test environment.

## 07 · Heavier contact and rock impacts

> collision physics needs to be more. driving into other vehicles needs to push them in a natural but slightly exaggerated way - example: collide into the right back of a vehicle should push that vehicle into a spin based on the pushing force
>
> running over rocks should also cause more jump/bounce, or if its big enough, a collision where the car either stops or jolts away

Car contact now applies an impulse at the point of impact. A harder hit transfers more momentum, and an off-center hit also rotates the car around its center. AI rivals carry that rotation and sideways motion before recovering their driving line.

Smaller rocks kick the wheel that hit them and launch the chassis, which falls back under gravity. Larger rocks stop or deflect a buggy depending on the angle. Tested mirrored rear-corner hits, centered contact, wheel-specific bounce, head-on and glancing rock hits, and AI laps on the populated course.

## 08 · Calmer impacts and AI rock avoidance

> the car with the most push force should bounce back as much as it does.. and not bounce so much off rocks either, its not bumper cars on a tivoli

> the ai need to be better at avoiding big rocks

Reduced rebound and weighted car contact toward the buggy carrying more speed into the hit. That buggy keeps more forward momentum, while the car it hits can still spin from a rear-quarter contact. Smaller rocks retain the wheel kick with a lower hop. Larger rocks remove the inward impact speed, leaving a glancing hit room to slide away.

AI rivals now scan up to 13 m ahead, compare lines around larger rocks, and slow down if their best route is tight. The simulation checked that a rival moved around a rock placed directly on its normal line without contact and that both rivals still completed laps on the populated course.

## 09 · Five cave arches and valid laps

> add stony arcs along the tracks, say 5 of them for now\.. each driver needs to pass through them in order for a lap to count, so drivers wont cut shortcuts too much

> the acrs, should be more.. like a cross-section from a cave.. a naturally formed arc, not built by human hand

Added five irregular rock arches along the loop. Each is a continuous, asymmetric rock formation with an uneven opening. The checkpoint numbers are painted on the dirt before each arch. The rock footings block cars and are visible to the AI obstacle planner.

A separate tracker for each driver records forward crossings through the five openings. A lap counts after all five have been crossed in order and the driver crosses the start line forward. The HUD shows each car's next checkpoint and completed laps. Reset restarts the counters with the cars.

## 10 · Finish-line arch and weathered stone

> first arc, should be on the finish line.. and not that.. low poly.. same details as the pebbles and rocks

Moved arch 1 onto the checkered start and finish line and staged all three buggies behind it. The first crossing starts the lap. Drivers then pass arches 2–5 in order and return through arch 1 to finish it.

Rebuilt the arches with a finer rounded rock surface, uneven erosion, and a subtle grain. Their gray-beige tint uses the same base color as the larger scattered rocks.

## 11 · Bedrock profiles

> the arcs are a bit.. too wobbly.. they look like roots with a stone texture

Reworked each arch as an opening through a broad piece of bedrock. A steadier opening, flatter faces, and wider shoulders replace the rounded tube profile. Small surface variations and weathered bands give the stone detail without making the silhouette ripple. Widened the physical footings to follow the new bases.

## 12 · Boulder formations

> now they look man made again.. it should consist of boulders.. rocky formation

> thats it! thats the look

Rebuilt each checkpoint from overlapping boulders of different shapes and sizes. Buried base rocks, leaning side boulders, and larger rocks bridging the opening give the five formations their structure. Loose rubble spreads out around the feet. The visible base rocks and rubble also supply collision shapes for the cars and the AI obstacle planner. The checkpoint positions and lap rules carry through to this approved look.

## 13 · Tighter handling and more grip

> handling is terrible, the cars needs to turn better - have better grip basically

Made steering respond sooner and increased how sharply the player buggy can turn, especially at medium speeds. The tires now pull the buggy's direction of travel toward its new heading on the same physics step. Normal cornering has more lateral grip, and braking is stronger so the driver can set up for tighter bends. The handbrake still releases grip for intentional drifts, and collision spins still carry through.

In a fixed-input simulation starting at 36 km/h, holding the same turn for 0.6 seconds changed the buggy's heading by 103° instead of 48°, with the sideways slip angle falling from 13° to 7°. The check also covered reverse steering, braking, and straight-line speed.

## 14 · Sand dust and dirt gravel

> now, add particle spray behind each wheel, based on wheel size and ground its on.. more smoke from sand.. more gravel from dirt

Added separate spray emitters to all four wheels on the player buggy and both rivals. Larger wheels throw more and larger particles. Sandy shoulders produce a thicker, longer-lived dust cloud. The dirt track throws more gravel, which follows an arc and bounces once it hits the ground. Speed and sideways slip increase the spray, and a wheel stops emitting when it lifts clear of the surface.

The particles share one reusable render batch, replacing the older dust sprites. Rear tire marks still show on the ground.

## 15 · Three vehicle profiles and an AI-only race

> reduce the top speed slightly.. then use this current car as out baseline.. each vehicle has 3 attributes.. mass (used when pushing), handling and speed.. this vehicle has a score of 5 in each, a vehicle can have a total of 15. We need two more vehicles.. a faster and a heavier.. but they need to be balanced. Set it up so we have 3 AI racing each other and driving one of each type of vehicle (same model for now) and adjust values so the races are balanced but clearly different vehicles in speed, handling and pushing others (or be pushed) - basically - the speedster should have a hard time pushing the heavy

> leave me out of the race while we balance

> also have the AIs also drift, when suitable

| Vehicle | Mass | Handling | Speed | Total |
| --- | ---: | ---: | ---: | ---: |
| Standard | 5 | 5 | 5 | 15 |
| Speedster | 3 | 4 | 8 | 15 |
| Heavy | 7 | 6 | 2 | 15 |

Lowered the Standard's top speed from 55.8 to 52.6 km/h. The Speedster gains speed on straights but gives up grip and pushing power. The Heavy is slower and turns in more cleanly, and its mass makes it harder to shove or spin. Each stat affects the driving model and the AI's pace or line choice. All three profiles still use the same buggy model.

The balance session runs with three AI entrants and no player car. The camera defaults to watching the Standard. Click the watch button or press C to switch cars. The AI uses controlled slides on faster, tighter bends and settles the car when dodging rocks or recovering from contact. Slides leave tire marks and throw more spray.

In the final AI-only simulation, rolling lap averages were 15.59 s for the Standard, 15.65 s for the Speedster, and 16.40 s for the Heavy. All three used corner drifts. In matched impacts, the Heavy transferred roughly 3.5 times as much speed to the Speedster as the Speedster transferred to the Heavy.

## 16 · Persistent wheel marks and rock-impact recovery

> ok, lets add proper tracks in the ground.. I suggest a texture that updates and works as a filter, differently for sand than dirt.. so tracks are persistent as they drive, slide, collide etc?

> when a car collides with a big rock, have it come to a stop after it aligns based on collision angle and speed.. remove the bounce but allow it to slide to the side/rotate.. instead - add a dizzy effect on the driver based on how hard the impact was, the effect is  swirly thing spinning above the vehicle - max 3 seconds.. during this - the driver cant drive

> tracks are too sharp.. like pencil lines.. they need to be much softer

Wheel movement now writes into a persistent ground texture. The sand picks up feathered ruts and light edges, while the dirt shows deeper scuffs, especially when tires move sideways. Airborne wheels leave no marks. Tracks build up as the cars race and clear when the race resets.

Larger rocks absorb the inward speed of a hit. The remaining sideways motion and rotation settle into a stop. A yellow swirl spins above a dizzy driver while steering and acceleration are disabled. The duration scales with impact speed and caps at three seconds. AI rivals check for a way around the rock before getting back up to speed. Smaller rocks retain their suspension kick.

## 17 · Smoother car motion

> is it just me or do the cars.. jolt a bit? they seem to skip a few pixles to the side sometimes..

Two visible snaps came from direct AI heading changes when a rival changed its planned line, and from collision corrections that moved overlapping hitboxes apart in one step. The AI now turns toward its new heading over several steps. The camera and car rendering interpolate between physics steps, and the visible car eases over the small distance of a collision correction while its hitbox separates immediately. Actual impact forces, rock stops, and wheel contact positions still come from the physics simulation.

## 18 · Distinct racers, smarter lines, and a four-race test

> lets work on the two other vehicle models.. the speedster is a bit longer and the heavy is.. bulkier.. references:

> AI needs to consider shortcuts over sand when it's beneficial for them.. I noticed they simply avoid sand as if it was lethal for them

> the tracks left by the cars shows clearly that AI cars always drives the exact same paths.. or very very hard tries to

> start logging game data - dizzy effects happens way too often.. last track the standard AI was stuck at a boulder for quite some time cause everytime it so much as touched it, it was dizzied

> and set a race to 5 laps, restart the race when one of them reaches 5 laps and run 4 complete races.. we should see different winners and we can compare and check how the numbers works for us

The vehicle sheet guided the silhouettes. The Speedster is #99, with a longer, lower chassis, a skull nose, flame paint, and smaller front wheels. The Heavy is #88, with bulkier wheels, armored hubs, a raised intake, a stone ram, and tusks. The Standard keeps its previous model. Wheel effects use the new wheel sizes, and the collision footprints follow the two new bodies.

Rivals now compare the actual length of potential lines, the time lost crossing sand, and the traffic and rocks ahead. They can accept a sandy cut when the shorter path pays off and return to the dirt for checkpoints. The starting lane and preferred line vary between races or laps, and rivals can change line around slower traffic.

Light rock contacts no longer stun a driver. The stun uses the inward impact speed, and the same boulder cannot trigger another stun until the buggy clears it and recovers. The downloadable race log records impacts, stuns, checkpoint passes, lap times, line choices, and periodic car positions. It is saved locally in the browser.

The balance session runs four five-lap races. A winner ends each race, and the next grid starts automatically after a short pause. The starting lanes rotate, the camera remains on the watched AI, and the results stay on screen. The simulation comparison uses the same cars, track, collisions, and checkpoint rules as the live race.

### Four-race comparison

| Race | Winner | Time |
| --- | --- | ---: |
| 1 | Standard | 85.30 s |
| 2 | Speedster | 84.72 s |
| 3 | Standard | 83.75 s |
| 4 | Speedster | 82.24 s |

The first calibration run exposed a race with 19 stuns for the Speedster. The final run raised the inward-impact threshold to 5.4 m/s, added recovery grace, and increased the AI's planned clearance around rocks. No car exceeded five stuns in a race after that change. Across the four races, the Standard recorded 9 stuns, the Speedster 12, and the Heavy 17. All three used sand cuts, and the Heavy finished four laps in every race before a rival reached five.

See [balance-results.json](balance-results.json) for the lap times, line changes, sand time, and rock-impact totals for each car.

## 19 · Heavy stun resistance

> ok, lets make the heavy harder to stun when it hits rocks, its heavy after all.. keep the 15 point budget and run another 4 AI-only races at 5 laps each, then compare wins, lap times and stuns

Added 1.25 m/s of rock-stun resistance for each mass point above the Standard's mass score. The Heavy needs a 7.9 m/s inward impact to stun, compared with 5.4 m/s for the other two. The stun duration also uses the higher threshold, so a Heavy that takes a qualifying hit recovers sooner from the same impact. The Heavy still stops or slides when it hits the rock. Its scores remain 7 mass, 6 handling, and 2 speed.

Reran the same four grids at five laps per race. Lap averages include each car's completed laps before the winner ended the race.

| Vehicle | Wins before → after | Avg. lap before → after | Stuns before → after |
| --- | ---: | ---: | ---: |
| Standard | 2 → 2 | 16.76 → 16.53 s | 9 → 11 |
| Speedster | 2 → 2 | 16.85 → 15.91 s | 12 → 8 |
| Heavy | 0 → 0 | 18.05 → 17.45 s | 17 → 0 |

The new winners were Speedster (74.10 s), Speedster (81.59 s), Standard (84.51 s), and Standard (84.32 s). The Heavy completed four laps each time. See the [previous run](balance-results.json) and the [Heavy resistance run](balance-results-heavy.json) for the full car-by-car results.

## 20 · One more speed point for the Heavy

> move 1 point from handling to speed, try 3 races

Shifted the Heavy from 7 mass, 6 handling, and 2 speed to **7 mass, 5 handling, and 3 speed**. Its point budget stays at 15, and its rock-stun threshold stays at 7.9 m/s. The AI-only series now runs three five-lap races.

Compared the same first three starting grids with the previous Heavy. Lap means include completed laps before the winner ended each race.

| Vehicle | Wins before → after | Avg. lap before → after | Stuns before → after |
| --- | ---: | ---: | ---: |
| Standard | 1 → 0 | 16.44 → 17.03 s | 8 → 8 |
| Speedster | 2 → 3 | 16.08 → 16.29 s | 4 → 5 |
| Heavy | 0 → 0 | 17.46 → 18.50 s | 0 → 1 |

The Speedster won all three races in 80.72 s, 79.36 s, and 85.63 s. The Heavy completed four laps each time. The higher top speed did not yield a faster average lap in this run. Full results are in [balance-results-heavy-speed.json](balance-results-heavy-speed.json).

## 21 · Drive the Heavy

> let me run a race driving the heavy

The default game now seats the player in #88, the 7 mass / 5 handling / 3 speed Heavy, against the Standard and Speedster. The grid waits for the Start Race button or the first accelerator input. The player can complete all five laps even if an AI rival finishes earlier. The result shows the finishing place and time, and Reset stages a fresh race.

The AI-only three-race series is still available at [the balance URL](http://127.0.0.1:5173/?balance=1), with the original rotating grids and camera controls.

## 22 · AI obstacle and traffic decisions

> ok, check the logs.. the AI is just awful at driving...

> no, cant be a fix for that specific curve.. as the track might change, new tracks be added etc

> the AI also needs to treat other cars as obstacles if they are infront of them and in their planned path.. if next to them - they can prioritize to push them

The live race log showed the player finishing in 60.17 s while both rivals had three completed laps. Two boulders accounted for 194 logged AI contact events, including repeated scrapes. The planner had assumed an ideal starting position and a quicker lane change than the buggies could actually make.

The shared planner now starts from the actual car position, checks a longer route using the buggy's real lane-change rate, and brakes according to the distance to an obstruction. A car that repeats contact backs out and commits to a clear lane long enough to get past. Forward traffic, including the player, affects the route and can cap the following car's speed. A suitable opponent alongside is a different case. A heavier buggy can choose a controlled nudge when the intended line is clear.

The logged obstacle pair was used as a regression fixture. In nine controlled approaches, the old AI took 5.15 s to over 15 s through the test section and repeatedly hit rocks. The revised AI cleared all nine without a hit in 3.82–4.95 s. Moving the obstacle pair to three positions exercised the same planner, including one successful back-out. A separate traffic check confirmed that a rival passed a parked player car and that the Heavy moved toward a Speedster alongside.

## 23 · Two log jumps

> lets add two types of road bumps.. first is a thin log across the road, with dirt ramped up on both sides. The other is a thick log with dirt ramped up on the side cars comes from, both should leave the vehicles airborn for a suitable amount of time - depending on speed ofc..

Added a thin log early in the lap with dirt banked on both sides, and a thicker log on the run back toward the finish with a longer bank on the approach side. The thin log launches in either direction. The thick log launches from the banked approach.

The suspension follows the ramp surface as the wheels climb it. A fast enough crossing launches the buggy when its trailing wheels reach the crest. Gravity brings it back down, with reduced steering influence and reduced traction in the air. Tire marks and wheel spray pause while airborne, and each jump is recorded in the race log.

In controlled crossings the thin bump gave about 0.26 s of airtime at 18 km/h and 0.56 s at 50 km/h. The thick jump gave about 0.41 s and 0.89 s at the same speeds. All three AI cars logged jumps during a complete five-lap race.

## 24 · Buried logs and sprung buggies

> no.. those looks wont do.. they look like brown straws and a piece of cardboard leaning on them.. compare the jumps with the dirt track... it should be an uneven log.. and dirt.. piled up against it.. covering it.. it should stick out on the sides..

> "The proving ground needs WebGL 2. Try a browser with hardware acceleration enabled."

> the jump.. happens too late.. I can see the cars drop after the edge and THEN they jump..?

> trigger takeoff? isn't this just a .. gravity physics thing? if has speed, fly.. or does this need to be .. built - because three.js doesnt have it pre-existing?

> ok, also give the.. cars a bit of suspension so they.. move a bit more "organically" in the bends.. breaks, rough starts, when hit from the side and so on.. I realize these are cars made of rocks and logs .. but still.. some bounce feeling from suspension would increase the overall feeling

Rebuilt both jumps as raised sections of the dirt track, using the same continuous texture as the rest of the course. The banks cover the centers of the logs and taper into the road. Irregular bark, split ends, and clods around the shoulders make the buried logs visible.

Replaced the takeoff markers with wheel contact and vertical momentum. Three.js renders the scene. The arcade physics update samples the surface under the wheels, follows the uphill motion while supported, and applies gravity through the jump and landing. Steep exposed log faces scrub speed. At 50 km/h the thin and thick banks now gave about 0.33 s and 0.70 s of airtime, with both takeoffs already rising at the front of the crest.

The chassis now rides on damped springs for pitch, roll, and bounce. Acceleration lifts the nose, braking dips it, cornering shifts the load outward, and side impacts and landings can set the body rocking. Each wheel follows the surface separately.

Separated renderer initialization errors from scene setup errors so the WebGL message describes renderer startup failures. A fresh browser load reached the starting grid with no console errors. The production build and controlled suspension tests passed, and all three AI cars jumped during a complete five-lap race.

## 25 · More suspension travel on landing

> ok, can we make the suspension compress a bit more when they land? a little bounce and then settle.. especially if one wheel hits the ground first

Gave each wheel a separate landing shock. The buggy's airborne pitch and roll, plus the surface height under each tire, determine which wheel touches first. That wheel compresses first and carries more of the impact, tipping the chassis toward the loaded corner. The other shocks follow as their wheels come down. The suspension rebounds briefly and then settles through damping.

In a controlled tilted drop, the left rear compressed about 58 ms before the right front. A level drop compressed all four together. Both produced a visible rebound and then settled. The race physics still controls when the buggy leaves and returns to the ground.

## 26 · Steering around a blocked lane

> look at the data... when I block the ai path.. they drive sideways to pass me, log downloaded

The downloaded race showed several passing targets flipping sides while the player was stopped nearby. The AI could move toward the new lane at a fixed sideways rate even as it braked, while its nose followed a separate heading.

The AI now spends its available road speed on both forward travel and the turn into a new line. Its heading follows that arc, and the planner gives an in-progress pass more weight before changing sides. If a car stops too close to turn around a stationary blocker, it waits briefly, checks behind, and backs up to create room. Race samples now include heading, forward speed, and sideways speed.

Verified three passes around a parked car. A moving rival steered around directly. Both close starts backed out once, turned around the blocker, and cleared it without moving the parked buggy.

## 27 · Reactive prehistoric foliage

> great! now\.. foliage.. some dino era proper plants.. and maybe wines on the arcs? some wines hanging and reacting to passing cars..
>
> foliage wont block cars, but should react to them... maybe even get torn apart if speed is high

Fern, cycad and horsetail groves bend in the wake of a buggy. A faster brush strips leaflets and scatters debris. Vines hang from the actual boulder surfaces, sway when a buggy passes beneath and can lose their loose ends. These effects leave the cars' motion alone.

## 28 · Parking after the fifth lap

> ai cars that are done with the race.. have them drive off the track and park outside the track - each of them finds a "free" spot to park at
>
> when the player car finishes the 5 laps, Ai takes over and parks it the same way

Finishers choose an off-road pull-off, reserve a space and brake to a stop. The same controller parks the player buggy after its final lap. Routes account for rocks, nearby cars and reserved spaces. In a simulation, all three drivers finished parking in separate off-road spots.

## 29 · An infield grazer

> next .. we need this guy added.. he walks INSIDE of the track - NEVER enters the track.. it needs to look like the reference, can be smoother and not that exact low poly.. if a car runs into it, its like running into a rock.. the dino does not notice and does not care. The dino never tramples a car that went off road. Plants it eats grows back after 30 seconds or so. The dino walks to a nearby plant when it decides it is hungry
>
> iterate over your design enough times so it looks like the reference and not a .. papier mache from kindergarten
>
> it looks a bit like a balloon animal.. edges between limbs and body needs to be fixed, and it needs rigging
>
> its an animal, not a brick.. it needs to move and bend organicly.. it has a spine.. not a 40m cane

The first pass used separate limb meshes. The shoulders, hips, shins and feet now share one skin bound to a 15-bone rig. The chest and pelvis flex separately during steps and turns. The legs solve for ground-relative ankle targets, and the shorter neck and tail follow the body's motion with a delay along their length. The neck lowers gradually for grazing and the jaw hinges when chewing.

The grazer picks reachable ferns from a navigation grid inset from the dirt by 3.65 metres for body and tail clearance. It routes around occupied ground and can wait when a car blocks its way. Its torso works as a moving set of solid rock contacts for the existing car physics. Simulated 95 seconds of movement and feeding. The grazer stayed inside the clearance boundary, and the first fern returned 30 seconds after being eaten.

## 30 · Grazer close-up and animation pass

> ok, check him walking, turning and eating in the actual game.. if he still looks stiff or his feet slide, tune it until it feels like an animal - also check if it looks like he limps or has a knee broken...
>
> when he eats plants, they need to vanish smoothly, increase the realism factor for the dino textures as well
>
> make the pause/menu camera follow the dino, so we can both look
>
> fix the sphere eyes and the painted on smile.. make it generically more real

The ready and pause views follow the grazer at a closer angle. Escape pauses the race while the grazer carries on. Resume returns the camera to the car. The close-up exposed an extended stance and a raised rear foot at the start of grazing. Foot contacts now stay in world space through stance, and the knees solve toward stable forward or rearward bend directions. Steps land under the body after the grazer turns. A foot left at the edge of its reach takes a short settling step.

The face now has a shaped muzzle, inset eyes with lids, recessed-looking nostrils, and a separate jaw with an actual mouth opening. Skin relief and color variation use bind-pose coordinates so the scales follow the limbs. The bite pulls and folds the fern into the mouth over about half a second. It still regrows after about 30 seconds.

Walk, turns, grazing, and the pause camera were reviewed in the live game. The animation simulation sampled all four knees and ankles, the feeding transition, and fern regrowth.

## 31 · One skinned dinosaur mesh

> seems must be fixed.. it needs to be ONE single object.. and then rigged

The legs, torso, neck, upper skull and tail are now generated as one connected surface. The jaw, eye details, claws, ridges and collar are included in the same indexed skinned mesh and use the same 41-bone skeleton. The neck and tail deform through weighted bones, which carry the motion across their joins with the torso. The eyes, lids and lower jaw retain independent movement through bones in that skeleton.

Verified that the game model contains exactly one render mesh, that the main skin forms one connected component, and that vertex weights are normalized. Rechecked walking, turns and the grazing pose using the unified rig.

## 32 · Race setup and shared camera

> same camera distance when following the dino and angle as for the cars.. lets build the start screen.. player can pick vehicle and number of opponents.. up to 5 opponents, total of 6 vehicles.. minium 2 (one opponent)

The ready and pause views track the grazer using the same fixed offset, angle, and tilt-shift as the racing camera. The start screen lists the Standard, Speedster, and Heavy with their current mass, handling, and speed ratings. It opens with Heavy and two opponents selected. The opponent selector supports one to five rivals, and the standings show only the resulting field. Larger fields reuse the existing vehicle types with distinct race numbers and a second starting row.

The player starts in the middle of the front row, with the grid set back from the finish arch for visibility. Space on the grid was verified for every field size, and the two- and six-car races were started in the browser with different player vehicles.

## 33 · Starting countdown

> add a countdown when the race is started before it actually starts

Once the grid is staged, the race camera shows 3, 2, 1, then GO. Cars stay on the grid and the race clock stays at zero through the countdown. Controls and AI start together at the logged green flag. Pause freezes the count and returning to setup cancels it. The same countdown runs before each AI-only race.

Verified the starting state and transition into racing in the browser. The timing check covered all cues, pause, and a single green flag with only post-countdown time passed to the race.

## 34 · Unique race colors

> make some part of the vehicles tinted per player/ai so the vehicles are easier to distinguish from each other, decide a set list of 6 colors and assign them randomly to the vehicles - each color only used once

Each starting grid draws from red, blue, yellow, green, purple, and orange in shuffled order. The player and AI use the same draw, and the assignment stays fixed through the race. Each car has its own canopy dye, with the original spots or stripes visible over it. The standings show a matching color dot beside each car's number.

Checked 50 shuffles for duplicate colors and verified that all six vehicle models use their assigned canopy material. The production build passed.

## 35 · Mouth closure and grazing clearance

> the issue with our dino.. is the mouth.. and that its neck clips through the shoulders when it eats

The lower jaw now fits the upper muzzle in the resting pose, with the darker mouth interior recessed. A smaller jaw hinge movement opens the mouth during chewing. The grazing pose keeps the neck base seated on the chest and reaches forward before lowering the head. Fern approach distance follows the revised reach.

Reviewed the closed mouth and the shoulder midway through and at full bend in a browser close-up. The pose check sampled jaw clearance at different chew phases, and the final bite stays above ground.

## 36 · Fins grown from the back

> the studs on its back also needs to be part of the one single mesh and maybe.. more like fin like attributes?

Seven swept fins now grow from the same connected surface as the back. The center fins are taller and the smaller fins taper toward the neck and tail. The fins use the existing spine weights and have a darker tint near their tips.

Verified that the fins are part of the main connected surface, sampled their heights, and checked the silhouette from the race camera.

## 37 · Checkpoint bird

> right... what we need now\.. is a prehistoric bird.. that sits on the arc at start.. and flies to the next arc the player needs to pass through.. and then the next.. so two things:
>
> it needs to small but big enough to be noticeable.. it needs to fly FAST to the next arc.

A small feathered flier perches on the start arch. Its teal and coral plumage and pale wing flashes make it visible from the racing camera. It takes off when the player's ordered checkpoint advances, flies directly to the next arch, and folds its wings there. A raycast finds the top of each perch on the actual rock mesh. It returns to the start arch on the lap loop and stays there when the player finishes.

Checked the perch from the live start screen, drove through the start arch, and tested all five flights and mid-flight retargeting. The five arch hops took about 0.54 to 1.03 seconds.

## 38 · Bird silhouette and flight arc

> here's our bird. it needs to face the path the cars comes from, so it "knows" when to take off
>
> when it takes off.. it should take off almost straight up, as if it spreads its wings and jumps at the same time, then fly to the next arc in an.. arc motion.. before it comes down and settles

The reference guided the red body, hooked beak, cream ruff, multicolored wing layers, and long tail. At each perch the bird looks toward a point on the approaching stretch of road. The player's checkpoint crossing triggers a small hop with the wings opening and the beak briefly parting. The bird gains height before it turns and builds forward speed. It glides over the middle of the arc, slows above the next perch, extends its feet, and folds its wings on touchdown.

Checked the new silhouette in the live game and drove through the start arch. A flight simulation verified upstream-facing perches, a steep initial climb, and controlled arrivals on all five hops. Flight times remain about half a second to one second on this track.

## 39 · Connected bird rig and follow camera

> again you built a body with multiple balloon like meshes.. instead of a single mesh that gets rigged? have the camera follow the bird and zoom in on it a bit and you'll see what I mean

The torso, neck, head, upper bill, wing roots, tail base, and feet now form a connected skin. The feather layers, eyes, and hinged lower bill are bound into the same indexed mesh and ten-bone skeleton. Wing roots bend with the shoulder joints, the wingtips fold at the wrists, and the feet tuck during flight and extend toward the actual perch surface. The close-up exposed the first folded-wing pose, so the wrist and shoulder folds were adjusted and the ruff and wing layers reshaped.

Press B to toggle the close-up in the menu or during a player race. The Bird camera button does the same during a race, and the local URL with `?bird` opens directly in that view. It follows the bird through flight. Verified the mesh count and connected main surface, and used the camera to inspect the live perched and flying poses.

## 40 · Wings-up study

> ok, lets start with just the bird.. with wings straight up. so we can fix the details

The local `?bird=study` view loads only the game bird, a neutral ground, and studio lighting. Both wing joints are held vertically. Drag or zoom to inspect the pose. The view uses the same skinned asset as the checkpoint bird.

## 41 · Perching feet and horizontal study pose

> start with the feet.. its not a duck.
>
> hold the wings straight out, not up

Each foot now has three splayed front toes, a rear grip toe, and tapered dark talons. The toes and talons are sculpted into the connected skin and continue to move with the existing foot bones. The study holds the wings straight out at shoulder height and frames both tips. Checked the toe silhouettes and the new pose in the live study.

## 42 · Long-winged bird silhouette

> follow this guide
>
> one mesh, rigged.. or we will get weird seams

Used the right-hand reference for a long hooked bill, hunched neck, two-layer cream ruff, narrower breast, long primary feathers, and a tapered tail. The bird still uses one indexed skinned mesh and one ten-bone skeleton. The main surface connects the body, neck, upper bill, feet, and wing roots. Blended shoulder and wrist weights carry the new wing shape through the folds. The study keeps the wings horizontal and frames the longer span.

Checked the live study from front and side views, verified a 3.75-unit span with the wings out, and adjusted the folded pose until the feathers cleared the level perch in the rig test.

## 43 · Forward-facing perches and dusty takeoffs

> ok, turn the bird around so it wont have to turn around twice every time it flies
>
> and make it take off in a dust of .. dust and a few feathers

Each perch faces the next perch in checkpoint order. The bird turns into that heading during the descent and keeps it for the next launch. Takeoff shakes a small dust burst off the rock and releases five tumbling feathers. The dust uses the existing wheel particle renderer with the arch surface as its starting height.

Checked all five headings and launches, including the lap wrap. An airborne retarget produces no additional burst. Verified the effect from the normal race camera.

## 44 · Feather edges from above

> the feather ends on the birds are so even they seem cut with scissors.. check the bird from above and you'll see it

From above, the wing and tail tips lined up in nearly straight rows. Staggered the lengths of the primary feathers, secondary feathers, coverts, and tail feathers. Individual tips now have rounded profiles with an asymmetric curve and occasional small notches. The feathers still share the bird's skinned mesh and rig.

Compared the silhouettes in the live bird study. The local `?bird=study&view=top` URL opens directly from above.

## 45 · Rolling boulders and parked-car recovery

> when a car hits a boulder, move the boulder (roll it) based on collision direction, speed  and vehicle weight
>
> just witnessed ai waste a lot of time getting by my parked car instead of either push my car or cut through sand

Loose boulders now take an impulse along the contact normal. The same vehicle mass values used for car collisions affect the impulse, and bigger boulders resist movement more. A rolling boulder tumbles as it travels, loses speed to ground resistance, and updates the position used by collisions and AI. Loose boulders reset between races. The rock-hit log includes roll speed.

Rivals can consider a wider sand line around stationary traffic. A close rival checks the path it can steer through from its current position and keeps moving slowly on a clear bypass. If the route is tight and the contact path is clear, a car with enough mass can make a short nudge before reconsidering the pass.

In matched head-on impacts the Heavy rolled the test boulder about 3 metres and the Speedster about 0.7 metres. A sand pass cleared a parked car in 1.35 seconds. The Heavy nudged past a closer blocker in 2.29 seconds. In an artificial rock corridor the Heavy moved the blocker before backing up to replan. The production build and live race start passed.

## 46 · The Eight

> ok, add one more track, the Eight.. with a jump over the track in the intersection. the start is at the intersection so first arc is directly after it

Race setup now offers Dirt Loop and The Eight, and switching tracks keeps the selected vehicle and opponent count. The Eight has two lobes and a 232-metre route. Its start line is at the crossing on the flat lane, with the first arch 6.4 metres beyond it. Later in the lap, a dirt takeoff ramp and a low landing bank carry cars over the crossing. The existing wheel-support and gravity simulation determines how far each car flies. Race logs include the track ID.

Verified a six-car starting grid through the track selector, ordered checkpoint and lap counting, and six AI completing a lap in simulation. The low lane stayed flat. Jump tests at 10 to 14 metres per second cleared that lane, while the slower run could undershoot and land on the crossing.

## 47 · Logs at every jump

> the jump, any jump.. should always be a log.. with ramped gravel/dirt.. the log can vary in size (diameter) but it needs to have an inner core, bark etc

The Eight's takeoff now uses the same log construction as the Dirt Loop bumps. A thicker trunk with irregular bark and visible growth rings at both ends sits at the lip of the dirt bank. Gravel lines the approach. Wheel physics samples the log itself, and the dirt texture follows the ramp without stretching into long streaks.

Checked the visible log from the race camera and verified both end caps, the bark material, the tire contact profile, and the flat lower lane. Six AI completed a lap in simulation after the change.

## 48 · Burying the crossover log and removing airborne grip

> ... the log is OVER the track.. there is no ramped up dirt.. the log looks like a dried out sausage.. did you render and verify the look before you decided it was done?

The race screenshot showed how much of the trunk was exposed. The Eight's approach is now a dirt mound with gravel shoulders that wrap around the log. The exposed ends show the bark and growth rings. The dirt mesh and wheel contact use the same height profile. Two low-angle WebGL views showed the grade from the approach and the log embedded at the crest.

> Once airborn.. cars goes where cars go. Turning the wheel turns the .. wheels.. not the car. Being airborn means you have zero grip

Airborne cars carry their horizontal velocity from takeoff. Steering still turns the front wheels, and existing spin and impacts can affect the car. Traction, throttle, braking and AI avoidance resume on contact with the ground. Rivals resume planning from their actual landing position.

A full-steering player test and an AI test with a parked car in the landing path each held heading and horizontal velocity for 88 airborne steps. The first AI step after landing stayed within 20 centimetres of touchdown. The lower lane stayed flat, and all six AI completed a lap in simulation.

## 49 · Blended shoulders and uneven terrain

> ok, blend that patch into the surrounding sand.. give it the same dirt and gravel texture as the ramp and get rid of that sharp edge. check it from the normal race camera, and lets add some elevation mixes into the tracks.. like sloped curves, pot holes and stuff like that

The Eight's takeoff and landing shoulders now use the same granular dirt texture as the road. Their opacity falls as the bank meets the sand, softening the perimeter. The landing bank still supports the wheels at the same height.

Both tracks now have two banked bends and two uneven stretches with staggered potholes. The outside of each bend rises, and the potholes dip roughly 24 to 27 centimetres into raised dirt. The road mesh and suspension use the same height profile, so the wheels follow the visible surface.

Checked the crossover from the normal race camera in WebGL. In simulation, all six AI completed a lap on both tracks and the lower crossing stayed flat. Jump tests at 10 to 14 metres per second still cleared it.

## 50 · Crash wheels and Crossroads

> when a car crashes (dizzy) - also have all four wheels fall to the sides, to pop back in place when the car can drive again.. and lets add a third track with a long straight section, tight curves, multiple crossings, jumps

All four wheels tumble outward when a driver is stunned and snap back as the dizzy timer ends. The animation uses the existing timer for players and rivals. It moves the visible wheels while the suspension and collision system retain their normal contact points.

Crossroads adds a 331-metre lap with a long start straight, tight end bends, and two crossings. Cars first drive through both crossings on the flat straight and later jump back over the same straight from opposite directions. Both jumps reuse the gravel-banked log construction. The layout has five ordered checkpoint arches.

Started Crossroads with a six-car grid in the browser. At 12 metres per second the simulation cleared both crossings, and six AI completed two laps each. Wheel checks verified the outward fall, the return after a stun, and the race reset.
