# Build: THUG LIFE 1 — top-down 2D pixel crime drama

## Your task
Build this game. Start with a playable VERTICAL SLICE (Prologue + Chapter 4 "Payroll"), not the whole game.
Before writing code, propose the project structure and wait for my OK.

## Tech
- Phaser 3 + TypeScript + Vite (web build, runs in browser)
- Base resolution 480x270, integer scaling (pixel-perfect, no smoothing)
- Data-driven: dialogue, chapters, choices and meters live in JSON files, not hardcoded
- Placeholder art: simple colored pixel sprites/rectangles until real art exists
- Save system: localStorage, 3 manual slots + autosave at chapter start

## Pitch
Port Ashby (fictional Great Lakes port city), June 1939 – December 1941, epilogue 1946.
Three men are pulled into a gang war. Player switches between them by chapter.
~50% story (explore, dialogue, choices, investigation), ~50% action (top-down shooting, stealth, short car chases).
5 endings. Only ONE ending has all three protagonists survive. Mo dies in the other four.
Tone: grounded noir with pulp energy. Rain, neon, radio news, swing music. Deaths are permanent. Not satire.

## Protagonists (all male)
1. DESMOND "DEZ" CARTER, 38 — the veteran. Ex-enforcer for boss Gus Morrow, served 8 years for a killing Morrow ordered.
   Released June 1939 owing Morrow $4,000. Wants to go straight for daughter Lucy (12), raised by his sister Ada.
   Play: tank, more HP, shotgun / Thompson. Ability BULL RUSH (charge, knocks enemies out of cover, 20s cooldown). Theme: blues guitar.
2. MARCO "MO" ROSSI, 20 — the kid. Dock kid, father killed in a crane accident. Supports mother Rosa. Worships Dez.
   Loves Lena Kowalski (shipping clerk). Reckless, funny, loyal. The draft is his way out.
   Play: fast, dual pistols, sprint/slide. Ability QUICK DRAW (3s slow-mo, 25s cooldown). Theme: swing trumpet.
3. JULIAN PRICE, 29 — the brains. Morrow's bookkeeper. Father's bank failed in 1933, father killed himself.
   SECRET: FBI informant for Agent Walter Haines (caught cooking books; inform or 20 years). Grows to love the crew.
   Play: stealth, silenced pistol, rifle, lockpicking. Ability READ THE ROOM (shows enemies, sight lines, exits for 8s, 30s cooldown). Theme: solo piano.

## Supporting cast
Gus Morrow (64, boss of the Morrow Outfit) · Sal & Nicky Ferro (rival gang; Nicky is unstable) · FBI Agent Walter Haines ·
Lt. Cal Brennan (crooked cop) · Ada Carter (Dez's sister) · Lucy Carter (Dez's daughter) · Rosa Rossi (Mo's mother) · Lena Kowalski (Mo's girlfriend)

## Districts (hub areas)
The Docks (Mo's turf) · Little Calabria (Morrow's club "The Olive Branch") · Brick Row (Ada & Lucy; main hub) ·
Lakeshore (casino, City Hall; finale) · The Flats (Ferro territory, rail yards)

## Real history used as background (radio, newspapers)
Sep 1 1939 Germany invades Poland (during Ch.4 heist) · Sep–Oct 1940 first US peacetime draft + lottery (first number drawn was 158 = Mo's number) ·
Dec 7 1941 Pearl Harbor (radio announces it during the finale)

## Chapters
| Ch | Title | Date | Playable | Summary |
|----|-------|------|----------|---------|
| P | Release Day | Jun 1939 | Dez | Leave prison; Mo picks him up in a stolen Packard (driving tutorial); first fight |
| 1 | Old Debts | Jun 1939 | Dez | Meet Morrow, get the $4,000 debt and the crew; collect a debt; Lucy won't open the door |
| 2 | The Bookkeeper | Jul 1939 | Julian | Stealth break-in at Ferro office; ends revealing Julian hands a copy to Haines |
| 3 | Dock Rats | Aug 1939 | Mo | Dock riot vs Ferros; meet Lena |
| 4 | Payroll | Sep 1 1939 | All (switch) | Armored payroll heist; Nicky Ferro kills a cop; crew blamed |
| 5 | Wanted | Sep 1939 | Dez | Escape police dragnet; hide at Ada's; chess with Lucy |
| 6 | Two Masters | Jan 1940 | Julian | Steal Morrow's master ledger. CHOICE C1 |
| 7 | The Ferro Boys | May 1940 | Mo | Revenge raid after Ferros burn Rosa's laundry; spare or kill a young Ferro gunman |
| 8 | Number 158 | Oct 1940 | Mo/Dez | Draft registration; lottery; Mo gets one-year hardship deferment |
| 9 | Lakeshore | Jul 1941 | Julian | Case the casino; Ferro accountant knows Julian's secret |
| 10 | The Rat | Sep 1941 | Dez | Investigation (corkboard clues) proves Julian is the informant. CHOICE C3 |
| 11 | Greetings | Nov 1941 | Mo | Induction notice: board train at Union Station 7 PM, Sun Dec 7 1941; goodbyes; dancing with Lena |
| 12 | Morrow's Table | Dec 5 1941 | Dez | Morrow's plan: hit the Ferros' casino Sunday night, then kill the rat. Offers Dez the Outfit |
| 13 | Sunday Train | Dec 7 1941 | Mo | Union Station. CHOICE C2 (only on Brothers path) |
| 14 | Lakeshore Casino | Dec 7 1941 | All (switch) | Finale gunfight; radio announces Pearl Harbor; Mo dies if present |
| 15 | The Crown | Dec 8 1941 | Dez | Face Morrow. CHOICE C4 (skipped on Brothers path) |
| E | Epilogue | 1946 | varies | One of five endings |

## Hidden meters (never shown as numbers)
- CREW_TRUST 0–100, start 40. Up: sharing loot, covering for each other, honesty, forged ledger in C1. Down: lies, leaving someone behind, greed, real ledger in C1.
- MO_HOPE 0–100, start 30. Up: Dez mentoring Mo, sparing the young Ferro, time with Lena, encouraging the draft. Down: encouraging violence, needless kills, mocking Mo's dreams.
Show effects through dialogue and small details (Mo stops carrying his gun on Sundays, Julian calls Dez by his first name).

## Key choices
- C1 (Ch6, Julian): give Haines REAL ledger or FORGED ledger
- C3 (Ch10, Dez): ACCUSE publicly / CONFRONT privately / BURY evidence.
  If CONFRONT and CREW_TRUST >= 60 → JULIAN_CONFESSED = true (Dez + Julian plan with Haines to protect all three).
  If CONFRONT and trust < 60 → Julian lies (flag SUSPECTED). ACCUSE → Morrow hunts Julian.
- C2 (Ch13, Mo): BOARD the train or GO to the casino. Only offered if Brothers gate is met; otherwise Mo automatically goes to the casino.
- C4 (Ch15, Dez): TAKE the crown (kill Morrow) or WALK away.

## Ending logic (evaluate in this order, first match wins)
1. BROTHERS: JULIAN_CONFESSED && MO_HOPE >= 60 && C2 == BOARD → all three survive (no Ch15; Haines arrests Morrow that night)
   — otherwise Mo goes to the casino and DIES in Ch14 —
2. RAT: C1 == REAL && !JULIAN_CONFESSED && CREW_TRUST < 40 → Julian sells everyone out in Ch15
3. KINGPIN: C4 == TAKE
4. PRICE OF SILENCE: C3 == ACCUSE && C4 == WALK
5. LAST SUMMER: everything else (default)

## Endings
1. BROTHERS — Mo's train leaves as Dez and Julian walk into the casino with FBI backup; Morrow and Ferros arrested. 1946: Mo returns from Europe with a Purple Heart, marries Lena; the three run "Carter & Price Motors" on Brick Row. Lucy calls Dez "Dad." Final shot: three of them on the garage roof at sunset.
2. PRICE OF SILENCE — Mo dies holding a stairwell so Julian can escape. Julian flees on a freighter. Dez goes home broken. 1946: a letter with Mo's photo: "I'm sorry. I am."
3. KINGPIN — Nicky Ferro shoots Mo in the back; Dez kills Morrow and takes the city. Ada and Lucy leave. 1946: Dez alone at the head of a long empty table.
4. RAT — Mo dies in a three-way raid (FBI, Ferros, crew). Dez gets life. 1946: Julian in Arizona under a new name, can't bring himself to play poker.
5. LAST SUMMER — Mo takes a shotgun blast meant for Dez while the radio announces Pearl Harbor; asks whether the army would have taken him. 1946: Dez takes Lucy to the beach; Julian, now a soldier, sends a postcard from Europe.

## Gameplay systems
- Core loop: explore hub → plan job (loud/quiet, gear) → mission → cutscene + meter changes
- Shooting: twin-stick (WASD + mouse, full gamepad). Lethal both ways (enemies die in 2–3 hits, player in 4–5). No regen, first-aid kits only. Low cover reduces damage. Destructible props. Manual reloads, scarce ammo.
- Enemy AI: flank, retreat when hurt, call backup, surrender when outnumbered (sparing affects meters)
- Weapons: Colt M1911, S&W .38 revolver, Thompson M1928, Winchester 1897 shotgun, Springfield rifle, dual pistols (Mo), Molotov, brass knuckles, blackjack
- Dialogue: 2–4 options; timed choices at key moments (timeout = silence, counts as a choice)
- Investigation: examine clues, link them on a corkboard
- Optional relationship scenes: chess with Lucy, poker with Mo, dancing with Lena (affect meters)
- Radios in hubs: news follows the story calendar, swing music
- Driving: short scripted top-down chases (Packard, Ford V8, truck)
- Money buys weapons, ammo, suits (small armor), gifts. Dez's debt shown in pause menu. No XP / skill tree.
- Difficulty: Story / Standard / Noir (one-hit kills both ways). Chapter select after first completion.

## Presentation
- In-engine cutscenes: letterbox bars, camera pans/zooms, dynamic 2D lighting
- Illustrated cutscenes for key moments (full-screen, larger pixel art, limited-frame animation)
- Film noir lighting, rain, fog, December snow, cigarette smoke
- Chapter transitions: spinning newspaper headline, then a tearing calendar page
- Flashbacks: sepia + film grain
- Sprites 32x48 gameplay, 64x96 cutscenes, 8-direction movement. ~64-color palette: faded browns/olives, amber streetlights, cold blue moonlight, red only for blood and neon
- District colors: Docks gray-blue, Little Calabria red-gold, Brick Row brown, Lakeshore cream-green, Flats rust-orange
- Audio: jazz/blues score; character themes play together for the first time in the Brothers finale

## Vertical slice acceptance criteria
- Prologue: walk out of prison, short drive, one brawl, dialogue with Mo
- Ch4: playable heist switching between Dez, Mo and Julian with their abilities; cops + Ferro enemies with basic AI; cover, ammo, health kits
- Radio plays the Sep 1 1939 Poland news during the heist; scripted cop-killing cutscene at the end
- Meters and flags save/load correctly; a debug overlay (F1) shows meter values and flags
- Ending logic implemented as a pure, unit-tested function covering all 5 endings