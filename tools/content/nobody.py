"""Ending 6, Nobody Walks Away: the variant Chapters 14 and 15 (the Chapter 13 branch lives in ch13_15.py).

Reached when Julian gave Haines the real ledger (C1), Dez accused him in front of Morrow (C3), and both
CREW_TRUST and MO_HOPE are below 20. Chapter 13 sets NOBODY_PATH; the chapter steps below run on it.
"""
from kit import Map, seq, say, fx, npc, enemy, prop, write


def casino_map():
    m = Map(40, 24, ';')
    m.fill(1, 19, 38, 4, '.')
    m.fill(1, 18, 38, 1, '#')
    m.fill(18, 18, 4, 1, ';')
    m.room(1, 1, 10, 8, ',')
    m.put(6, 8, ';')
    m.room(30, 1, 9, 8, ',')
    m.put(34, 8, ';')
    m.puts('c', (14, 6), (25, 6), (14, 13), (25, 13), (19, 9), (20, 9), (8, 14), (31, 14))
    m.puts('L', (13, 3), (26, 3), (13, 15), (26, 15))
    return m.rows()


CASINO_PROPS = [prop('roulette', 15, 4, True), prop('roulette', 23, 4, True), prop('cards', 15, 11, True), prop('cards', 23, 11, True),
                prop('bar', 2, 15, True), prop('bar', 5, 15, True), prop('piano', 35, 12, True), prop('safe', 2, 2, True)]

# ================= CHAPTER 14 (Nobody) - the door =================
door = {
    'title': 'The Lakeshore Casino - Sunday night', 'district': 'Lakeshore', 'radioDate': '1941-12-07', 'radioTicker': True,
    'ambient': 0.45, 'rain': True, 'music': 'swing', 'medkits': 3, 'map': casino_map(),
    'party': [{'id': 'dez', 'x': 18, 'y': 21}],
    'props': CASINO_PROPS,
    'interactables': [
        {'id': 'mk1', 'x': 3, 'y': 5, 'pickup': 'medkit'}, {'id': 'am1', 'x': 9, 'y': 11, 'pickup': 'ammo'},
        {'id': 'am2', 'x': 30, 'y': 11, 'pickup': 'ammo'},
    ],
    'enemies': [
        enemy('ferro', 14, 8, group='floor', alert=True), enemy('ferroTommy', 25, 8, group='floor', alert=True),
        enemy('ferro', 10, 12, group='floor', alert=True, role='flanker'), enemy('ferro', 29, 12, group='floor', alert=True),
        enemy('thugBlackjack', 19, 13, group='floor', alert=True), enemy('ferro', 5, 5, group='floor', alert=True),
        enemy('ferroTommy', 34, 4, group='floor', alert=True),
    ],
    'barks': [
        {'speaker': 'DEZ', 'text': "Mo. MO. ...Somebody's gonna pay for that door.", 'delay': 600},
        {'speaker': 'NICKY', 'text': "Gus says hello, Carter! He called ahead!", 'delay': 5000},
    ],
    'objectives': [{'text': 'Survive the casino floor', 'until': 'CLEARED_floor'}],
    'onStart': {'cutscene': 'ch14_nobody_mo'},
    'completeOn': 'CLEARED_floor',
    'onComplete': {'cutscene': 'ch14_nobody_julian'},
}

# ================= CHAPTER 14 (Nobody) - Nicky and Sal =================
bosses = {
    'title': 'The Lakeshore Casino - 9:14 PM', 'district': 'Lakeshore', 'radioDate': '1941-12-07', 'radioTicker': True,
    'ambient': 0.4, 'rain': True, 'medkits': 2, 'map': casino_map(),
    'party': [{'id': 'dez', 'x': 19, 'y': 15}],
    'props': CASINO_PROPS,
    'interactables': [{'id': 'mk2', 'x': 36, 'y': 16, 'pickup': 'medkit'}, {'id': 'am3', 'x': 19, 'y': 17, 'pickup': 'ammo'}],
    'enemies': [
        enemy('nicky', 33, 3, group='bosses', alert=True), enemy('sal', 3, 3, group='bosses', alert=True),
        enemy('ferroTommy', 36, 5, group='bosses', alert=True), enemy('ferro', 6, 6, group='bosses', alert=True, role='flanker'),
        enemy('ferro', 37, 20, group='bosses', alert=True, delay=4000, role='flanker'),
    ],
    'barks': [
        {'speaker': 'NARRATOR', 'text': "The band has stopped playing. The radio hasn't.", 'delay': 400},
        {'speaker': 'RADIO', 'text': "...we interrupt this program. The Japanese have attacked Pearl Harbor, Hawaii, by air...", 'delay': 2600},
        {'speaker': 'SAL', 'text': "Desmond! It's just you now! Just you!", 'delay': 7000},
        {'speaker': 'DEZ', 'text': "Yeah, Sal. Just me.", 'delay': 9400},
    ],
    'objectives': [{'text': 'Nicky and Sal Ferro', 'until': 'CLEARED_bosses'}],
    'completeOn': 'CLEARED_bosses',
    'onComplete': {'dialogue': 'ch14_nobody_out'},
}

out14 = seq(
    ('NARRATOR', "Nicky Ferro. Sal Ferro. The Ferro family ends on the casino carpet, under the chandeliers."),
    ('RADIO', "...the President will address a joint session of Congress tomorrow at noon..."),
    say('NARRATOR', "Dez walks out of the Lakeshore Casino alone, holding his side. Nobody stops him. There's nobody left to.",
        effects=fx(['CH14_DONE', 'MO_DEAD', 'JULIAN_DEAD'])),
)

# ================= CHAPTER 15 (Nobody) - The Crown, no choice =================
m = Map(42, 18, ',')
m.fill(17, 1, 1, 16, '#'); m.put(17, 9, 'D')               # dining room | kitchen
m.fill(18, 1, 10, 16, ';')
m.fill(28, 1, 1, 16, '#'); m.put(28, 9, 'D')               # kitchen | back hall
m.room(31, 1, 10, 9, ','); m.put(31, 5, 'D')               # Morrow's office
m.puts('c', (21, 4), (24, 4), (21, 13), (25, 12), (33, 12), (38, 12))
m.puts('L', (5, 4), (10, 13), (22, 8), (35, 13), (36, 6))
crown = {
    'title': 'The Olive Branch - Monday, December 8, 1941', 'district': 'Little Calabria', 'radioDate': '1941-12-08', 'radioTicker': True,
    'ambient': 0.55, 'rain': True, 'medkits': 1, 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 3, 'y': 15}],
    'doors': [
        {'x': 17, 'y': 9, 'requiresFlag': 'CLEARED_dining', 'lockedText': "They're holding the kitchen door."},
        {'x': 28, 'y': 9, 'requiresFlag': 'CLEARED_kitchen', 'lockedText': "Somebody's leaning on the other side."},
        {'x': 31, 'y': 5, 'requiresFlag': 'CLEARED_hall', 'lockedText': "Not with them still out here."},
    ],
    'npcs': [npc('morrow', 'MORROW', 37, 3, cast='morrow', dialogue='ch15_nobody_morrow', once=True, face=180)],
    'props': [prop('bar', 2, 1, True), prop('bar', 5, 1, True), prop('table', 5, 7, True), prop('table', 10, 10, True),
              prop('table', 13, 5, True), prop('piano', 9, 1, True), prop('desk', 35, 3, True), prop('safe', 39, 1, True)],
    'enemies': [
        enemy('goon', 8, 5, group='dining', alert=True), enemy('goonShotgun', 14, 3, group='dining', alert=True),
        enemy('goon', 12, 12, group='dining', alert=True, role='flanker'), enemy('goon', 6, 10, group='dining', alert=True),
        enemy('goonTommy', 22, 6, group='kitchen'), enemy('goon', 25, 14, group='kitchen'), enemy('goonShotgun', 20, 15, group='kitchen'),
        enemy('goon', 33, 14, group='hall'), enemy('goonTommy', 38, 15, group='hall'), enemy('goon', 36, 11, group='hall', role='flanker'),
    ],
    'barks': [
        {'speaker': 'DEZ', 'text': "(Every breath hurts.) One room at a time, Desmond. One room at a time.", 'delay': 800},
        {'speaker': 'RADIO', 'text': '"Yesterday, December 7th, 1941 - a date which will live in infamy..."', 'delay': 6000},
        {'when': {'flag': 'CLEARED_dining'}, 'speaker': 'DEZ', 'text': "Kitchen.", 'delay': 300},
        {'when': {'flag': 'CLEARED_kitchen'}, 'speaker': 'DEZ', 'text': "...Hall. Then Gus.", 'delay': 300},
        {'when': {'flag': 'CLEARED_hall'}, 'speaker': 'MORROW', 'text': "(through the office door) Come in, Desmond. It's open now.", 'delay': 600},
    ],
    'interactables': [{'id': 'mk', 'x': 2, 'y': 12, 'pickup': 'medkit'}, {'id': 'am', 'x': 26, 'y': 2, 'pickup': 'ammo'},
                      {'id': 'am2', 'x': 30, 'y': 15, 'pickup': 'ammo'}],
    'objectives': [
        {'text': 'The dining room', 'until': 'CLEARED_dining'},
        {'text': 'The kitchen', 'until': 'CLEARED_kitchen'},
        {'text': 'The back hall', 'until': 'CLEARED_hall'},
        {'text': 'Gus Morrow', 'until': 'CH15_DONE'},
    ],
    'completeOn': 'CH15_DONE',
    'onComplete': {'cutscene': 'ch15_nobody_chair'},
}

morrow = seq(
    ('MORROW', "Desmond. You're bleeding on my rug."),
    ('MORROW', "The Ferros. The Rossi boy. The bookkeeper. All of it tidy, in one night. No rat. No loose ends."),
    ('DEZ', "Except me."),
    ('MORROW', "Except you. ...You were always like a son to me."),
    say('DEZ', "That's the problem, Gus.", effects=fx(['CH15_DONE'])),
)

# ================= cutscenes =================
FERRO = {'color': '#b0582c', 'hat': '#4a2a16', 'gun': 'm1911'}
cutscenes = {
    # Chapter 13: the train leaves, Lena searches the windows, the camera stays on the bench
    'ch13_empty_bench': {
        'actors': {},
        'steps': [
            {'type': 'letterbox', 'on': True}, {'type': 'freezeParty'},
            {'type': 'move', 'actor': 'mo', 'x': 6, 'y': 11, 'duration': 1600},
            {'type': 'wait', 'ms': 1200},
            {'type': 'move', 'actor': 'mo', 'x': 2, 'y': 14, 'duration': 2200},
            {'type': 'hide', 'actor': 'mo'},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "7:00. The Great Lakes Limited pulls out of Union Station."},
            {'type': 'pan', 'actor': 'lena', 'duration': 1200},
            {'type': 'move', 'actor': 'lena', 'x': 24, 'y': 5, 'duration': 4200},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "Lena walks the length of the platform, searching every window for him."},
            {'type': 'pan', 'x': 6, 'y': 11, 'duration': 1800},
            {'type': 'zoom', 'zoom': 1.6, 'duration': 1200},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "On the bench: a ticket to Fort Dix, in two halves."},
            {'type': 'wait', 'ms': 2200},
            {'type': 'fadeOut', 'ms': 1600},
        ],
    },
    # Chapter 14: Mo goes in first and holds the door
    'ch14_nobody_mo': {
        'actors': {
            'mo2': {'x': 19, 'y': 21, 'character': 'mo', 'gun': 'm1911'},
            'f1': {'x': 15, 'y': 13, **FERRO}, 'f2': {'x': 24, 'y': 13, **FERRO},
        },
        'steps': [
            {'type': 'letterbox', 'on': True}, {'type': 'freezeParty'},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "Gus Morrow made two phone calls this afternoon. The second was to Sal Ferro."},
            {'type': 'pan', 'x': 19, 'y': 16, 'duration': 900},
            {'type': 'zoom', 'zoom': 1.2, 'duration': 400},
            {'type': 'move', 'actor': 'mo2', 'x': 19, 'y': 16, 'duration': 2000},
            {'type': 'say', 'speaker': 'MO', 'text': "Dez, it's empty. Where's the band? Where's -"},
            {'type': 'face', 'actor': 'f1', 'to': 'mo2'}, {'type': 'face', 'actor': 'f2', 'to': 'mo2'},
            {'type': 'shoot', 'from': 'f1', 'to': 'mo2'},
            {'type': 'say', 'speaker': 'MO', 'text': "IT'S A SETUP! Dez, get to cover! I got the door! I GOT IT!"},
            {'type': 'shoot', 'from': 'mo2', 'to': 'f1'},
            {'type': 'shoot', 'from': 'f2', 'to': 'mo2'},
            {'type': 'wait', 'ms': 300},
            {'type': 'shoot', 'from': 'f1', 'to': 'mo2'},
            {'type': 'flash'},
            {'type': 'kill', 'actor': 'mo2'},
            {'type': 'wait', 'ms': 1400},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "No last words this time."},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "Only a matchstick on the casino carpet beside him."},
            {'type': 'hide', 'actor': 'f1'}, {'type': 'hide', 'actor': 'f2'},
            {'type': 'effects', 'effects': {'flags': {'MO_DEAD': True}}},
            {'type': 'zoom', 'zoom': 1, 'duration': 500},
            {'type': 'letterbox', 'on': False},
        ],
    },
    # Chapter 14: Julian comes too late; one exchange; Nicky shoots him in the back
    'ch14_nobody_julian': {
        'actors': {
            'julian2': {'x': 19, 'y': 22, 'character': 'julian', 'hidden': True},
            'nicky2': {'x': 26, 'y': 21, 'cast': 'nicky', 'gun': 'thompson', 'hidden': True},
        },
        'steps': [
            {'type': 'letterbox', 'on': True}, {'type': 'freezeParty'},
            {'type': 'fadeOut', 'ms': 500},
            {'type': 'teleport', 'actor': 'dez', 'x': 19, 'y': 12},
            {'type': 'pan', 'x': 19, 'y': 14, 'duration': 10},
            {'type': 'fadeIn', 'ms': 700},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "Smoke. Broken glass. Somebody running up the front steps, alone."},
            {'type': 'show', 'actor': 'julian2'},
            {'type': 'move', 'actor': 'julian2', 'x': 19, 'y': 15, 'duration': 2400},
            {'type': 'face', 'actor': 'dez', 'to': 'julian2'},
            {'type': 'pan', 'x': 19, 'y': 15, 'duration': 600},
            {'type': 'zoom', 'zoom': 1.2, 'duration': 700},
            {'type': 'say', 'speaker': 'JULIAN', 'text': "I tried to fix it."},
            {'type': 'wait', 'ms': 700},
            {'type': 'say', 'speaker': 'DEZ', 'text': "I know."},
            {'type': 'show', 'actor': 'nicky2'},
            {'type': 'move', 'actor': 'nicky2', 'x': 21, 'y': 20, 'duration': 900},
            {'type': 'shoot', 'from': 'nicky2', 'to': 'julian2', 'gun': 'smg'},
            {'type': 'shoot', 'from': 'nicky2', 'to': 'julian2', 'gun': 'smg'},
            {'type': 'flash'},
            {'type': 'kill', 'actor': 'julian2'},
            {'type': 'move', 'actor': 'nicky2', 'x': 30, 'y': 6, 'duration': 1400, 'remove': True},
            {'type': 'wait', 'ms': 900},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "Nicky Ferro shoots Julian Price in the back."},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "His father's pocket watch stops at 9:14."},
            {'type': 'effects', 'effects': {'flags': {'JULIAN_DEAD': True}}},
            {'type': 'wait', 'ms': 1200},
            {'type': 'fadeOut', 'ms': 1200},
        ],
    },
    # Chapter 15: they fire at the same moment; Dez sits in the chair and dies in it
    'ch15_nobody_chair': {
        'actors': {},
        'steps': [
            {'type': 'letterbox', 'on': True}, {'type': 'freezeParty'},
            {'type': 'face', 'actor': 'dez', 'to': 'morrow'}, {'type': 'face', 'actor': 'morrow', 'to': 'dez'},
            {'type': 'zoom', 'zoom': 2, 'duration': 900},
            {'type': 'wait', 'ms': 1400},
            {'type': 'shoot', 'from': 'dez', 'to': 'morrow'},
            {'type': 'shoot', 'from': 'morrow', 'to': 'dez'},
            {'type': 'flash'},
            {'type': 'kill', 'actor': 'morrow'},
            {'type': 'wait', 'ms': 1600},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "They fire at the same moment. Gus Morrow falls."},
            {'type': 'move', 'actor': 'dez', 'x': 37, 'y': 2, 'duration': 3200},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "Dez sits down in Morrow's chair. The chair he could have had."},
            {'type': 'wait', 'ms': 1500},
            {'type': 'kill', 'actor': 'dez'},
            {'type': 'say', 'speaker': 'NARRATOR', 'text': "He dies in it."},
            {'type': 'zoom', 'zoom': 0.6, 'duration': 4000},
            {'type': 'fadeOut', 'ms': 2000},
            {'type': 'effects', 'effects': {'flags': {'MORROW_DEAD': True, 'DEZ_DEAD': True}}},
        ],
    },
}

write('missions', 'nobody', {'ch14_nobody_door': door, 'ch14_nobody_bosses': bosses, 'ch15_nobody': crown})
write('dialogue', 'nobody', {'ch14_nobody_out': out14, 'ch15_nobody_morrow': morrow})
write('cutscenes', 'nobody', cutscenes)
