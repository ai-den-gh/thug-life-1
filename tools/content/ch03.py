"""Chapter 3 - Dock Rats (August 1939, Mo). Rosa's laundry, meet Lena, hold the docks against the Ferros."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- Rosa's laundry, morning ----------------
m = Map(18, 11, ';')
m.fill(1, 1, 16, 2, ':')
laundry = {
    'title': "Rossi Hand Laundry, The Docks", 'district': 'The Docks', 'radioDate': '1939-08-15',
    'ambient': 0.15, 'music': 'swing', 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 8, 'y': 8, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('rosa', 'ROSA', 5, 3, cast='rosa', dialogue='ch3_rosa', once=True, face=90)],
    'props': [prop('table', 3, 4, True), prop('table', 11, 4, True), prop('barrel', 15, 2, True),
              prop('lockers', 1, 1, True), prop('plant', 16, 9)],
    'interactables': [
        {'id': 'radio', 'x': 14, 'y': 8, 'prop': 'record', 'label': 'Turn up the radio', 'once': True,
         'bark': {'speaker': 'MO', 'text': '"Over the Rainbow." Ma cries every time. Don\'t tell her I told you.'}},
        {'id': 'photo', 'x': 2, 'y': 8, 'prop': 'poster', 'label': "Pop's photo", 'once': True,
         'bark': {'speaker': 'MO', 'text': 'Pop. Crane cable snapped in \'33. Ferro Shipping never paid a dime.'}},
    ],
    'barks': [{'speaker': 'MO', 'text': 'Smells like starch and Ma\'s coffee. Best smell in the Docks.', 'delay': 900}],
    'objectives': [{'text': 'Say goodbye to Ma before work', 'until': 'CH3_ROSA'}],
    'completeOn': 'CH3_ROSA',
}

rosa = seq(
    ('ROSA', "Marco. You eat? You didn't eat."),
    ('MO', "I ate, Ma. I'll eat. Dez is takin' me down the piers today. Morrow says the Ferros are leanin' on the union boys."),
    ('ROSA', "Desmond Carter. Eight years in prison and you follow him like a duckling."),
    say('MO', "He's a good guy, Ma. He's just had bad luck. Like Pop.",
        choices=[ch("I'm gonna make enough to get us out of here.", 'money', effects=fx(meters={'MO_HOPE': -1})),
                 ch("Maybe I'll sign up for the Navy someday. See the world.", 'navy', effects=fx(meters={'MO_HOPE': 3})),
                 ch("(Kiss her on the cheek.) Don't worry so much.", 'kiss', effects=fx(meters={'MO_HOPE': 1}))]),
    say('ROSA', "Money from Gus Morrow is the kind that costs more than it pays. Your father knew that.", id='money', next='end'),
    say('ROSA', "The Navy. Ha. You get seasick on the ferry. ...But it's a nice dream. Keep it.", id='navy', next='end'),
    say('ROSA', "Somebody has to worry. Your father didn't, and look.", id='kiss', next='end'),
    say('ROSA', "Go. Be home for supper. And Marco - the girl at the shipping office asked about you.", id='end'),
    say('MO', "Lena? Lena Kowalski asked about ME?", effects=fx(['CH3_ROSA'])),
)

# ---------------- The piers ----------------
m = Map(36, 22, '_')
m.fill(1, 17, 34, 4, '~')                  # the lake
m.fill(6, 17, 3, 3, ':').fill(16, 17, 3, 3, ':').fill(26, 17, 3, 3, ':')  # piers
m.room(2, 2, 10, 7, ',')                   # shipping office
m.put(7, 8, '_')                           # office door
m.fill(14, 2, 21, 2, '=')                  # dock road
m.puts('c', (14, 8), (15, 8), (14, 9), (20, 11), (21, 11), (27, 7), (28, 7), (24, 14), (11, 13), (12, 13), (31, 12), (5, 12))
m.puts('L', (13, 6), (22, 6), (31, 6), (9, 15), (24, 16))
docks = {
    'title': 'Pier 9, The Docks', 'district': 'The Docks', 'radioDate': '1939-08-15', 'ambient': 0.3, 'fog': True,
    'music': 'swing', 'medkits': 1, 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 18, 'y': 6, 'weapons': ['dualPistols'], 'melee': 'fists'},
              {'id': 'dez', 'x': 34, 'y': 3, 'joinFlag': 'CH3_DEZ_ARRIVES', 'weapons': ['shotgun'], 'melee': 'fists'}],
    'npcs': [
        npc('lena', 'LENA', 5, 4, cast='lena', dialogue='ch3_lena', once=True, face=90),
        npc('dock1', 'DOCKHAND', 17, 12, cast='dockhand', dialogue='ch3_dockhand', once=True),
        npc('dock2', 'DOCKHAND', 9, 11, cast='dockhand'),
    ],
    'props': [prop('crane', 17, 14, True), prop('crane', 27, 14, True), prop('barrel', 33, 10, True),
              prop('barrel', 3, 14, True), prop('desk', 4, 3, True), prop('lockers', 10, 3, True)],
    'vehicles': [{'id': 'ferro_truck', 'x': 30, 'y': 2, 'w': 3, 'h': 2, 'color': '#6a2a6a', 'label': 'FERRO pickup', 'showFlag': 'CH3_RIOT'}],
    'interactables': [
        {'id': 'mk', 'x': 4, 'y': 7, 'pickup': 'medkit', 'if': {'flag': 'CH3_RIOT'}},
        {'id': 'am1', 'x': 22, 'y': 9, 'pickup': 'ammo'},
        {'id': 'am2', 'x': 30, 'y': 15, 'pickup': 'ammo'},
    ],
    'enemies': [
        enemy('thug', 33, 3, group='wave1', when={'flag': 'CH3_RIOT'}, delay=1200),
        enemy('thug', 34, 5, group='wave1', when={'flag': 'CH3_RIOT'}, delay=1600, role='flanker'),
        enemy('thugBlackjack', 32, 4, group='wave1', when={'flag': 'CH3_RIOT'}, delay=2000),
        enemy('ferro', 34, 8, group='wave1', when={'flag': 'CH3_RIOT'}, delay=2600),
        enemy('ferro', 33, 13, group='wave2', when={'flag': 'CLEARED_wave1'}, delay=1500, role='flanker'),
        enemy('ferroTommy', 34, 4, group='wave2', when={'flag': 'CLEARED_wave1'}, delay=2500),
        enemy('thug', 2, 15, group='wave2', when={'flag': 'CLEARED_wave1'}, delay=1800),
        enemy('ferro', 15, 3, group='wave2', when={'flag': 'CLEARED_wave1'}, delay=3500),
        enemy('thugBlackjack', 34, 11, group='wave2', when={'flag': 'CLEARED_wave1'}, delay=4200),
    ],
    'triggers': [
        {'x': 1, 'y': 1, 'w': 34, 'h': 20, 'if': {'flag': 'CLEARED_wave1'}, 'once': True, 'effects': fx(['CH3_DEZ_ARRIVES'])},
    ],
    'barks': [
        {'speaker': 'MO', 'text': "Shipping office is on the left. Be cool, Marco. Be cool.", 'delay': 1000},
        {'when': {'flag': 'CH3_RIOT'}, 'speaker': 'THUG', 'text': "Union's done on Pier 9! Sal says everybody pays or everybody swims!", 'delay': 400},
        {'when': {'flag': 'CH3_RIOT'}, 'speaker': 'MO', 'text': "Not on my pier, pal. SPACE to slide, Q for quick draw!", 'delay': 2600},
        {'when': {'flag': 'CH3_DEZ_ARRIVES'}, 'speaker': 'DEZ', 'text': "Heard the shooting from Water Street. You started a war without me, kid?", 'delay': 0},
        {'when': {'flag': 'CH3_DEZ_ARRIVES'}, 'speaker': 'MO', 'text': "They started it! TAB to switch, big man!", 'delay': 2600},
    ],
    'objectives': [
        {'text': 'Talk to the dockhand by the crane', 'until': 'CH3_UNION'},
        {'text': 'Find the shipping clerk (Lena)', 'until': 'CH3_LENA'},
        {'text': 'Hold Pier 9 against the Ferros', 'until': 'CLEARED_wave2'},
    ],
    'surrender': {'spare': fx(meters={'MO_HOPE': 3}), 'execute': fx(meters={'MO_HOPE': -6})},
    'completeOn': 'CLEARED_wave2',
    'onComplete': {'dialogue': 'ch3_after'},
}

dockhand = seq(
    ('DOCKHAND', "Rossi! Ferro's boys came by again. Said Pier 9 pays them now, not the union, not Morrow."),
    ('MO', "Pier 9 is where my pop worked. Nobody's payin' nobody."),
    say('DOCKHAND', "Tell it to the guys with the blackjacks. They come back at noon. Go say hi to the Kowalski girl before then, huh? She keeps askin'.",
        effects=fx(['CH3_UNION'])),
)

lena = seq(
    ('LENA', "Manifests, manifests... oh. You're Rosa's boy. The one who fell off Pier 4 last summer."),
    ('MO', "I was pushed. By physics. Marco Rossi. Mo. Hi."),
    ('LENA', "Lena. I do the books for the shipping line. Somebody's gotta keep the Ferros from stealing the ships, too."),
    say('LENA', "So what's a nice dock rat like you doing running around with Gus Morrow's people?",
        timeout={'seconds': 6, 'next': 'sil', 'effects': fx(meters={'MO_HOPE': -1})},
        choices=[ch("Helping out a friend. He just got out. He needs somebody.", 'friend', effects=fx(meters={'MO_HOPE': 2})),
                 ch("Making money. Real money. You'll see.", 'money', effects=fx(meters={'MO_HOPE': -2})),
                 ch("Honestly? I don't know. I'm figuring it out.", 'honest', effects=fx(meters={'MO_HOPE': 4}))]),
    say('LENA', "Loyal. Huh. That's rarer than money around here.", id='friend', next='end'),
    say('LENA', "Everybody down here says that. Then they're in the lake.", id='money', next='end'),
    say('LENA', "...That's the first honest thing a man's said in this office all year.", id='honest', next='end'),
    say('LENA', "Cat got your tongue? Cute.", id='sil', next='end'),
    say('LENA', "The Lakeshore Ballroom has swing on Saturdays. If you can dance as well as you fall off piers-", id='end'),
    say('NARRATOR', "Engines outside. Car doors. A lot of car doors.", effects=fx(['CH3_LENA', 'MET_LENA', 'CH3_RIOT'])),
)

after = seq(
    ('DEZ', "That's the last of 'em. You okay?"),
    ('MO', "I'm great. I'm GREAT. Dez, did you see the slide? The slide!"),
    say('DEZ', "I saw it. I also saw you run at a Thompson with two pistols.",
        choices=[ch("Good instincts, kid. Next time, use the crates.", 'mentor', effects=fx(meters={'MO_HOPE': 3, 'CREW_TRUST': 2})),
                 ch("You keep that up, you'll be the toughest guy on the docks.", 'hype', effects=fx(meters={'MO_HOPE': -3})),
                 ch("You could've died. Your mother would've had to bury you.", 'mom', effects=fx(meters={'MO_HOPE': 2}))]),
    say('MO', "Use the crates. Got it. I'm writin' it down. Mentally.", id='mentor', next='lena'),
    say('MO', "Toughest guy on the docks... yeah. Yeah!", id='hype', next='lena'),
    say('MO', "...Yeah. Ma'd kill me. Then she'd cry. Then she'd kill me again.", id='mom', next='lena'),
    say('LENA', "Marco Rossi! Are you out of your MIND?", id='lena'),
    ('MO', "Hi. Yes. Saturday? The ballroom?"),
    say('LENA', "...Wash the blood off first.", effects=fx(['LENA_SATURDAY'], meters={'MO_HOPE': 2})),
)

write('missions', 'ch03', {'ch3_laundry': laundry, 'ch3_docks': docks})
write('dialogue', 'ch03', {'ch3_rosa': rosa, 'ch3_dockhand': dockhand, 'ch3_lena': lena, 'ch3_after': after})
