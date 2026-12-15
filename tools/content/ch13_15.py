"""Chapters 13-15: Sunday Train (C2), Lakeshore Casino (finale), The Crown (C4)."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

BROTHERS_GATE = [{'flag': 'JULIAN_CONFESSED'}, {'meter': 'MO_HOPE', 'gte': 60}]
# Ending 6, Nobody Walks Away: everybody betrayed everybody. Checked before every other path.
NOBODY_GATE = [{'choice': 'C1', 'eq': 'REAL'}, {'choice': 'C3', 'eq': 'ACCUSE'},
               {'meter': 'CREW_TRUST', 'lt': 20}, {'meter': 'MO_HOPE', 'lt': 20}]
RAT_PATH = [{'choice': 'C1', 'eq': 'REAL'}, {'notFlag': 'JULIAN_CONFESSED'}, {'meter': 'CREW_TRUST', 'lt': 40}]

# ================= CHAPTER 13 - Union Station =================
m = Map(34, 16, ';')
m.fill(1, 1, 32, 3, '=')                         # the tracks
m.fill(1, 4, 32, 1, '.')                         # platform edge
m.puts('L', (5, 6), (15, 6), (25, 6), (10, 12), (22, 12))
station = {
    'title': 'Union Station - Sunday, December 7, 1941', 'district': 'Lakeshore', 'radioDate': '1941-12-07', 'radioTicker': True,
    'ambient': 0.35, 'snow': True, 'music': 'swing', 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 16, 'y': 13, 'weapons': [], 'melee': 'none'}],
    'npcs': [
        npc('rosa', 'ROSA', 9, 7, cast='rosa', dialogue='ch13_rosa', once=True, face=0),
        npc('lena', 'LENA', 11, 7, cast='lena', dialogue='ch13_lena', once=True, face=180),
        npc('conductor', 'CONDUCTOR', 24, 5, cast='conductor', dialogue='ch13_conductor', face=270),
        npc('s1', 'CROUPIER', 4, 9, cast='ped_soldier'), npc('s2', 'CROUPIER', 29, 8, cast='ped_soldier'),
        npc('s3', 'CROUPIER', 19, 9, cast='ped_porter'), npc('s4', 'CROUPIER', 14, 11, cast='ped_traveler'),
    ],
    'props': [prop('bench', 6, 11), prop('bench', 26, 11), prop('newsstand', 30, 12, True)],
    'barks': [
        {'speaker': 'MO', 'text': "Six-fifteen. Forty-five minutes. Ma's here. Lena's here.", 'delay': 900},
        {'speaker': 'RADIO', 'text': "(station loudspeaker) ...we interrupt this broadcast. The Japanese have attacked Pearl Harbor, Hawaii, by air...", 'delay': 6000},
        {'speaker': 'MO', 'text': "...Pearl Harbor? Where's Pearl Harbor?", 'delay': 11000},
    ],
    'objectives': [
        {'text': 'Say goodbye to Ma', 'until': 'CH13_ROSA'},
        {'text': 'Say goodbye to Lena', 'until': 'CH13_LENA'},
        {'text': 'Show the conductor your papers', 'until': 'CH13_DONE'},
    ],
    'completeOn': 'CH13_DONE',
    'onComplete': {'cutscenes': [{'if': {'flag': 'NOBODY_PATH'}, 'id': 'ch13_empty_bench'}]},
}

rosa13 = seq(
    ('ROSA', "Sandwiches. Two. And a sweater, because Fort Dix is cold, I read it."),
    ('MO', "Ma. The whole world's at war as of an hour ago. I don't think the sweater's gonna be the problem."),
    say('ROSA', "Then wear it to the war. Your father wore his.", effects=fx(['CH13_ROSA'], meters={'MO_HOPE': 2})),
)

lena13 = seq(
    ('LENA', "Did you hear? The radio. Everyone's saying we'll be in it by tomorrow."),
    say('MO', "Then I'm getting in on the ground floor.",
        branch=[{'if': {'flag': 'PROMISED_LENA'}, 'next': 'promise'}]),
    say('LENA', "Write every week, Marco. Every single week.", effects=fx(['CH13_LENA']), end=True),
    say('LENA', "You promised me. On the train. Remember.", id='promise'),
    say('MO', "I remember.", effects=fx(['CH13_LENA'], meters={'MO_HOPE': 2})),
)

conductor = seq(
    ('CONDUCTOR', "Papers, son. Inductees board car four."),
    say('NARRATOR', "Footsteps on the platform. Fast ones.",
        branch=[{'if': NOBODY_GATE, 'next': 'nobody'}, {'if': BROTHERS_GATE, 'next': 'gate'}, {'if': {'flag': 'SPARED_JOEY'}, 'next': 'joey'}]),
    # no gate: Mo learns about tonight and goes
    say('NARRATOR', "A Morrow gunman Mo knows from the club hurries past, buttoning his coat over a Thompson. Then another.", next='nogate'),
    say('MO', "Nine o'clock. The casino. Dez is gonna be there. They're all gonna be there.", id='nogate'),
    ('LENA', "Marco? Marco, where are you going? MARCO!"),
    say('NARRATOR', "The 7:00 to Fort Dix leaves without Private Rossi.",
        effects=fx(['CH13_DONE', 'MO_AT_CASINO'], choices={'C2': 'GO'}, meters={'MO_HOPE': -5}), end=True),
    # Joey warns him
    say('JOEY', "Mr. Rossi! Mr. Rossi - you let me go, in the yard - I owe you -", id='joey'),
    ('JOEY', "Nicky knows about tonight. Somebody sold it. It's a setup. They're gonna kill Carter at the casino."),
    ('MO', "...Dez."),
    say('NARRATOR', "The 7:00 to Fort Dix leaves without Private Rossi.",
        effects=fx(['CH13_DONE', 'MO_AT_CASINO'], choices={'C2': 'GO'}), end=True),
    # the gate: Dez and Julian come to see him off - and the choice is his
    say('DEZ', "Kid. Wait.", id='gate'),
    ('JULIAN', "We came to see you off. That's all. Nothing else is happening tonight that concerns you."),
    ('MO', "You're both wearing guns under those coats. You're going to the casino. Morrow's job."),
    ('DEZ', "It's handled. Julian and I made a deal with some people. Nobody gets hurt if you're on that train."),
    ('MO', "And if it goes wrong? You need me. You ALWAYS need me."),
    say('DEZ', "(Dez puts a hand on his shoulder.) What I need is for one of us to get out. One of us, Mo.",
        timeout={'seconds': 10, 'next': 'go', 'effects': fx(choices={'C2': 'GO'})},
        choices=[ch("(Get on the train.)", 'board', effects=fx(['CH13_DONE'], choices={'C2': 'BOARD'}, meters={'MO_HOPE': 5})),
                 ch("No. I'm coming with you.", 'go', effects=fx(choices={'C2': 'GO'}))]),
    say('MO', "...Car four. Okay. Okay, Dez.", id='board'),
    ('JULIAN', "Write to us. I'll correct your spelling."),
    say('NARRATOR', "The 7:00 to Fort Dix pulls out. Mo hangs out the window until he can't see them anymore.", end=True),
    say('DEZ', "...Then stay close and do what I say.", id='go'),
    say('NARRATOR', "The 7:00 to Fort Dix leaves without Private Rossi.", effects=fx(['CH13_DONE', 'MO_AT_CASINO']), end=True),
    # Nobody Walks Away: nobody comes
    say('NARRATOR', "The footsteps go past. A sailor, late for something.", id='nobody'),
    ('NARRATOR', "6:55. The big clock over the concourse. Mo sits on the bench with his ticket and watches the doors."),
    ('MO', "...Come on, Dez."),
    ('NARRATOR', "Dez doesn't come. Nobody comes."),
    ('MO', "Yeah. Okay. That's okay."),
    say('NARRATOR', "Mo tears the ticket in half, sets the halves on the bench, and walks out into the rain.",
        effects=fx(['CH13_DONE', 'MO_AT_CASINO', 'NOBODY_PATH'], choices={'C2': 'GO'})),
)

# ================= CHAPTER 14 - Lakeshore Casino =================
m = Map(40, 24, ';')
m.fill(1, 19, 38, 4, '.')
m.fill(1, 18, 38, 1, '#')
m.fill(18, 18, 4, 1, ';')
m.room(1, 1, 10, 8, ',')                          # cage
m.put(6, 8, ';')
m.room(30, 1, 9, 8, ',')                          # back office / stairwell
m.put(34, 8, ';')
m.puts('c', (14, 6), (25, 6), (14, 13), (25, 13), (19, 9), (20, 9), (8, 14), (31, 14))
m.puts('L', (13, 3), (26, 3), (13, 15), (26, 15))
casino = {
    'title': 'The Lakeshore Casino - Sunday night', 'district': 'Lakeshore', 'radioDate': '1941-12-07', 'radioTicker': True,
    'ambient': 0.45, 'snow': True, 'music': 'swing', 'medkits': 3, 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 18, 'y': 20}, {'id': 'julian', 'x': 21, 'y': 20},
              {'id': 'mo', 'x': 20, 'y': 21, 'joinFlag': 'CH14_MO_IN'}],
    'props': [prop('roulette', 15, 4, True), prop('roulette', 23, 4, True), prop('cards', 15, 11, True), prop('cards', 23, 11, True),
              prop('bar', 2, 15, True), prop('bar', 5, 15, True), prop('piano', 35, 12, True), prop('safe', 2, 2, True)],
    'interactables': [
        {'id': 'mk1', 'x': 3, 'y': 5, 'pickup': 'medkit'}, {'id': 'mk2', 'x': 36, 'y': 16, 'pickup': 'medkit'},
        {'id': 'am1', 'x': 9, 'y': 11, 'pickup': 'ammo'}, {'id': 'am2', 'x': 30, 'y': 11, 'pickup': 'ammo'},
        {'id': 'am3', 'x': 19, 'y': 15, 'pickup': 'ammo'},
    ],
    'enemies': [
        enemy('ferro', 14, 8, group='floor', alert=True), enemy('ferroTommy', 25, 8, group='floor', alert=True),
        enemy('ferro', 10, 12, group='floor', alert=True, role='flanker'), enemy('ferro', 29, 12, group='floor', alert=True),
        enemy('thugBlackjack', 19, 13, group='floor', alert=True), enemy('ferro', 5, 5, group='floor', alert=True),
        enemy('ferroTommy', 34, 4, group='upstairs', when={'flag': 'CLEARED_floor'}, delay=1500, alert=True),
        enemy('ferro', 36, 6, group='upstairs', when={'flag': 'CLEARED_floor'}, delay=2000, alert=True, role='flanker'),
        enemy('nicky', 33, 3, group='bosses', when={'flag': 'CLEARED_floor'}, delay=3000, alert=True),
        enemy('sal', 3, 3, group='bosses', when={'flag': 'CLEARED_floor'}, delay=3500, alert=True),
        enemy('ferro', 37, 20, group='bosses', when={'flag': 'CLEARED_floor'}, delay=5000, alert=True, role='flanker'),
        # Rat path: the federal men come in shooting at everybody
        enemy('gman', 2, 20, group='feds', when=[{'flag': 'CLEARED_floor'}] + RAT_PATH, delay=6000, alert=True),
        enemy('gman', 37, 21, group='feds', when=[{'flag': 'CLEARED_floor'}] + RAT_PATH, delay=6500, alert=True),
        enemy('gman', 20, 22, group='feds', when=[{'flag': 'CLEARED_floor'}] + RAT_PATH, delay=7000, alert=True),
    ],
    'triggers': [{'x': 1, 'y': 1, 'w': 38, 'h': 22, 'if': {'flag': 'CLEARED_floor'}, 'once': True, 'effects': fx(['CH14_MO_IN'])}],
    'barks': [
        {'speaker': 'DEZ', 'text': "They knew we were coming. Cover! TAB between us.", 'delay': 800},
        {'speaker': 'RADIO', 'text': "...the White House announces Japanese planes have attacked Pearl Harbor... all military personnel...", 'delay': 9000},
        {'when': {'flag': 'CH14_MO_IN'}, 'speaker': 'MO', 'text': "DEZ! I'm here! I'm here, I got the door!", 'delay': 0},
        {'when': {'flag': 'CH14_MO_IN'}, 'speaker': 'DEZ', 'text': "Mo?! You're supposed to be on a TRAIN!", 'delay': 2600},
        {'when': {'flag': 'CLEARED_floor'}, 'speaker': 'NICKY', 'text': "CARTER! You and me! Like the payroll! Remember the payroll?!", 'delay': 3500},
        {'when': [{'flag': 'CLEARED_floor'}] + RAT_PATH, 'speaker': 'FBI', 'text': "FEDERAL AGENTS! EVERYBODY ON THE FLOOR!", 'delay': 6200},
    ],
    'objectives': [
        {'text': 'Survive the casino floor', 'until': 'CLEARED_floor'},
        {'text': 'Take down Nicky and Sal Ferro', 'until': 'CLEARED_bosses'},
    ],
    'surrender': {'spare': fx(meters={'MO_HOPE': 1}), 'execute': fx(meters={'MO_HOPE': -3})},
    'completeOn': 'CLEARED_bosses',
    'onComplete': {'dialogues': [{'if': RAT_PATH, 'id': 'ch14_mo_raid'},
                                 {'if': {'choice': 'C3', 'eq': 'ACCUSE'}, 'id': 'ch14_mo_stairwell'}],
                   'dialogue': 'ch14_mo_shotgun'},
}

shotgun = seq(
    ('NARRATOR', "Nicky is down. Sal is down. For one second, it's quiet."),
    ('NARRATOR', "Then a Ferro with a shotgun rises from behind the bar, aimed at Dez's back. Mo sees it first."),
    ('MO', "DEZ-"),
    say('NARRATOR', "The blast takes Mo in the chest. He was standing exactly where Dez was."),
    ('DEZ', "Mo. Mo, look at me. Look at me, kid."),
    ('RADIO', "(somewhere, the casino radio) ...the President will address Congress tomorrow... all men of military age..."),
    ('MO', "...Hey, Dez. You think... you think the army would've taken me?"),
    say('DEZ', "...", choices=[ch("They'd have made you a general, kid.", 'end'), ch("They already did, Mo.", 'end')]),
    say('NARRATOR', "Marco Rossi, 22. December 7, 1941.", id='end', effects=fx(['MO_DEAD', 'CH14_DONE'])),
)

stairwell = seq(
    ('NARRATOR', "Morrow's men are coming up the front. For Julian. Gus never forgot."),
    ('MO', "Julian - the stairwell. Go. GO. I'll hold it."),
    ('JULIAN', "Mo, no - Morrow wants ME -"),
    ('MO', "Then he's gotta get through me. Nobody stays behind. Dez taught me that."),
    say('NARRATOR', "Mo holds the casino stairwell alone. Julian gets out through the roof. Mo doesn't come down."),
    say('NARRATOR', "Marco Rossi, 22. December 7, 1941.", effects=fx(['MO_DEAD', 'CH14_DONE'])),
)

raid = seq(
    ('NARRATOR', "FBI. Ferros. What's left of the crew. Everybody is shooting at everybody."),
    ('HAINES', "(through a bullhorn) CARTER! ROSSI! DROP YOUR WEAPONS!"),
    ('NARRATOR', "Somebody told the Bureau everything. Every name. The real ledger."),
    say('NARRATOR', "In the crossfire nobody sees who fires the shot that hits Mo. It doesn't matter."),
    say('NARRATOR', "Marco Rossi, 22. December 7, 1941.", effects=fx(['MO_DEAD', 'CH14_DONE'])),
)

# ================= CHAPTER 15 - The Crown =================
m = Map(26, 18, ',')
m.room(14, 1, 11, 8, ',')
m.put(14, 5, 'D')
m.puts('L', (5, 4), (5, 13), (20, 13))
crown = {
    'title': 'The Olive Branch - Monday, December 8, 1941', 'district': 'Little Calabria', 'radioDate': '1941-12-08', 'radioTicker': True,
    'ambient': 0.5, 'snow': True, 'music': 'blues', 'medkits': 2, 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 4, 'y': 15}],
    'doors': [{'x': 14, 'y': 5, 'requiresFlag': 'CLEARED_door', 'lockedText': "Morrow's men are in the way."}],
    'npcs': [npc('morrow', 'MORROW', 21, 3, cast='morrow', dialogue='ch15_morrow', once=True, face=180)],
    'props': [prop('bar', 2, 1, True), prop('bar', 5, 1, True), prop('table', 5, 8, True), prop('table', 9, 11, True),
              prop('desk', 19, 3, True), prop('safe', 23, 1, True), prop('piano', 9, 1, True)],
    'enemies': [
        enemy('goon', 9, 6, group='door', alert=True), enemy('goonShotgun', 12, 4, group='door', alert=True),
        enemy('goon', 11, 13, group='door', alert=True, role='flanker'), enemy('goonTommy', 16, 12, group='door', alert=True),
        enemy('goon', 20, 15, group='door', alert=True),
    ],
    'barks': [
        {'speaker': 'DEZ', 'text': "Gus is upstairs. Everybody between me and him had a choice this morning.", 'delay': 800},
        {'speaker': 'RADIO', 'text': '"Yesterday, December 7th, 1941 - a date which will live in infamy..."', 'delay': 5000},
        {'when': {'flag': 'CLEARED_door'}, 'speaker': 'DEZ', 'text': "Office. Now.", 'delay': 400},
    ],
    'interactables': [{'id': 'mk', 'x': 2, 'y': 12, 'pickup': 'medkit'}, {'id': 'am', 'x': 12, 'y': 16, 'pickup': 'ammo'}],
    'objectives': [{'text': "Get through Morrow's men", 'until': 'CLEARED_door'}, {'text': 'Face Gus Morrow', 'until': 'CH15_DONE'}],
    'surrender': {'spare': fx(meters={'CREW_TRUST': 1}), 'execute': fx(meters={'CREW_TRUST': -1})},
    'completeOn': 'CH15_DONE',
}

morrow15 = seq(
    ('MORROW', "Desmond. Sit. ...No? Standing, then. Like 1931."),
    ('MORROW', "The Rossi boy. I am sorry. I didn't want him there."),
    say('DEZ', "You never want anything, Gus. It just happens around you.",
        branch=[{'if': RAT_PATH, 'next': 'rat'}]),
    ('MORROW', "The Ferros are finished. The city is open. You can sit in this chair, or you can walk out that door with nothing."),
    say('DEZ', "(The gun is heavy. Mo is dead. Gus is sixty-four and smiling.)",
        timeout={'seconds': 12, 'next': 'walk', 'effects': fx(choices={'C4': 'WALK'})},
        choices=[ch("(Raise the gun.) Take the crown.", 'take', effects=fx(choices={'C4': 'TAKE'}, meters={'MO_HOPE': -10})),
                 ch("(Put the gun on his desk.) Walk away.", 'walk', effects=fx(choices={'C4': 'WALK'}))]),
    say('NARRATOR', "One shot. Gus Morrow dies in his own chair, under the photograph with the Mayor.", id='take'),
    say('DEZ', "Everybody downstairs works for me now.", effects=fx(['CH15_DONE', 'MORROW_DEAD']), end=True),
    say('DEZ', "Keep your chair, Gus. Sit in it alone.", id='walk'),
    say('NARRATOR', "Dez walks out into the snow on Monday morning with nothing. He goes home to Brick Row.",
        effects=fx(['CH15_DONE']), end=True),
    # Rat: Julian sold everyone; the Bureau is already outside
    say('NARRATOR', "Sirens. Not police. Black sedans, a dozen of them, across Mulberry Street.", id='rat'),
    ('HAINES', "(bullhorn) GUS MORROW. DESMOND CARTER. COME OUT WITH YOUR HANDS VISIBLE."),
    ('MORROW', "...The bookkeeper. Of course. The real ledger. He gave them all of it."),
    say('DEZ', "...Julian.", effects=fx(['CH15_DONE', 'DEZ_ARRESTED'])),
)

write('missions', 'ch13_15', {'ch13_station': station, 'ch14_casino': casino, 'ch15_crown': crown})
write('dialogue', 'ch13_15', {'ch13_rosa': rosa13, 'ch13_lena': lena13, 'ch13_conductor': conductor,
                              'ch14_mo_shotgun': shotgun, 'ch14_mo_stairwell': stairwell, 'ch14_mo_raid': raid,
                              'ch15_morrow': morrow15})
