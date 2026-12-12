"""Chapter 5 - Wanted (September 1939, Dez). Police dragnet; hide at Ada's; chess with Lucy."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- Brick Row alleys, crawling with cops ----------------
m = Map(38, 22, '_')
m.fill(1, 9, 36, 3, '=')                       # Brick Row (street)
m.fill(1, 8, 36, 1, '.').fill(1, 12, 36, 1, '.')
for x in (2, 11, 20, 29):                       # tenement blocks
    m.fill(x, 1, 7, 6, '#')
    m.fill(x, 14, 7, 6, '#')
m.puts('c', (10, 3), (19, 5), (28, 2), (10, 16), (19, 18), (27, 15), (35, 4))
m.puts('L', (5, 8), (14, 8), (23, 8), (32, 8), (9, 12), (27, 12))
m.put(32, 14, 'D')                              # Ada's back door (gated by flag)
dragnet = {
    'title': 'Brick Row - the dragnet', 'district': 'Brick Row', 'radioDate': '1939-09-03', 'radioTicker': True,
    'ambient': 0.62, 'rain': True, 'music': 'blues', 'stealth': {'loudFlag': 'CH5_LOUD', 'alarmFlag': 'CH5_SPOTTED'},
    'medkits': 1, 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 2, 'y': 13, 'weapons': ['m1911'], 'melee': 'fists'}],
    'vehicles': [
        {'id': 'cruiser1', 'x': 14, 'y': 9, 'w': 3, 'h': 2, 'color': '#20306a', 'label': 'POLICE'},
        {'id': 'cruiser2', 'x': 26, 'y': 10, 'w': 3, 'h': 2, 'color': '#20306a', 'label': 'POLICE'},
    ],
    'doors': [{'x': 32, 'y': 14, 'requiresFlag': 'CH5_KNOCKED', 'openFlag': 'CH5_AT_ADA', 'lockedText': 'Ada\'s back door. Knock first.'}],
    'interactables': [
        {'id': 'knock', 'x': 33, 'y': 13, 'label': "Knock on Ada's back door", 'if': {'notFlag': 'CH5_KNOCKED'},
         'effects': fx(['CH5_KNOCKED']), 'bark': {'speaker': 'ADA', 'text': "(through the door) ...Get in. GET IN."}},
        {'id': 'paper', 'x': 7, 'y': 13, 'prop': 'newsstand', 'label': 'Read the evening paper', 'once': True,
         'bark': {'speaker': 'DEZ', 'text': '"PATROLMAN SLAIN." My face on the front page. Again.'}},
        {'id': 'mk', 'x': 18, 'y': 7, 'pickup': 'medkit'},
        {'id': 'am', 'x': 10, 'y': 19, 'pickup': 'ammo'},
    ],
    'enemies': [
        enemy('cop', 8, 10, patrol=[[3, 10], [35, 10]]),
        enemy('cop', 19, 7, patrol=[[19, 7], [10, 7]]),
        enemy('cop', 16, 13, patrol=[[16, 13], [16, 20], [10, 20], [10, 13]]),
        enemy('sergeant', 27, 13, facing=180),
        enemy('cop', 33, 18, patrol=[[33, 18], [33, 14], [28, 14]]),
        enemy('cop', 30, 7, patrol=[[30, 7], [36, 7], [36, 2]]),
        enemy('cop', 36, 11, group='dragnet', when={'flag': 'CH5_SPOTTED'}, delay=4000, role='flanker'),
        enemy('sergeant', 1, 10, group='dragnet', when={'flag': 'CH5_SPOTTED'}, delay=5000),
        enemy('cop', 36, 20, group='dragnet', when={'flag': 'CH5_SPOTTED'}, delay=6000),
    ],
    'barks': [
        {'speaker': 'DEZ', 'text': "Ada's is the green door off the back alley, east end. Stay in the dark. Q to bull rush if it goes bad.", 'delay': 900},
        {'when': {'flag': 'CH5_SPOTTED'}, 'speaker': 'COP', 'text': "That's CARTER! All units, Brick Row!", 'delay': 0},
        {'when': {'flag': 'CH5_SPOTTED'}, 'speaker': 'DEZ', 'text': "Every cop I shoot is one more reason Lucy reads about me in the paper.", 'delay': 3000},
    ],
    'objectives': [
        {'text': "Reach Ada's back door at the east end", 'until': 'CH5_KNOCKED'},
        {'text': 'Get inside', 'until': 'CH5_AT_ADA'},
    ],
    'surrender': {'spare': fx(meters={'CREW_TRUST': 1, 'MO_HOPE': 1}), 'execute': fx(meters={'MO_HOPE': -5})},
    'completeOn': 'CH5_AT_ADA',
}

# ---------------- Ada's apartment ----------------
m = Map(18, 11, ':')
m.fill(10, 1, 7, 4, ',')
apartment = {
    'title': "Ada's apartment, third floor", 'district': 'Brick Row', 'radioDate': '1939-09-03', 'ambient': 0.3,
    'rain': True, 'music': 'blues', 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 2, 'y': 8, 'weapons': [], 'melee': 'none'}],
    'npcs': [
        npc('ada', 'ADA', 5, 3, cast='ada', dialogue='ch5_ada', once=True, face=90),
        npc('lucy', 'LUCY', 13, 3, cast='lucy', dialogue='ch5_lucy', once=True, **{'if': {'flag': 'CH5_ADA_TALK'}}),
    ],
    'props': [prop('table', 4, 4, True), prop('bed', 14, 1, True), prop('plant', 1, 1), prop('poster', 8, 1)],
    'interactables': [
        {'id': 'chess', 'x': 11, 'y': 5, 'prop': 'chess', 'label': 'Play chess with Lucy', 'minigame': 'chess',
         'if': {'flag': 'CH5_LUCY_TALK', 'notFlag': 'LUCY_CHESS'}},
        {'id': 'radio', 'x': 16, 'y': 8, 'prop': 'record', 'label': 'Radio', 'once': True,
         'bark': {'speaker': 'RADIO', 'text': '...Prime Minister Chamberlain: "This country is at war with Germany."'}},
        {'id': 'couch', 'x': 2, 'y': 2, 'prop': 'bench', 'label': 'Sleep on the couch', 'if': {'flag': 'CH5_LUCY_TALK'},
         'effects': fx(['CH5_SLEPT'])},
    ],
    'barks': [{'speaker': 'DEZ', 'text': 'Ada kept the chessboard. Eight years.', 'delay': 1000}],
    'objectives': [
        {'text': 'Talk to Ada', 'until': 'CH5_ADA_TALK'},
        {'text': 'Lucy is still awake', 'until': 'CH5_LUCY_TALK'},
        {'text': '(Optional) Play chess with Lucy', 'until': 'LUCY_CHESS'},
        {'text': 'Get some sleep on the couch', 'until': 'CH5_SLEPT'},
    ],
    'completeOn': 'CH5_SLEPT',
    'onComplete': {'dialogue': 'ch5_morning'},
}

ada = seq(
    ('ADA', "Every policeman in Port Ashby is looking for you, and you come HERE. Where your daughter sleeps."),
    say('DEZ', "I didn't kill that cop, Ada.",
        timeout={'seconds': 7, 'next': 'sil'},
        choices=[ch("It was Nicky Ferro. I watched him do it.", 'truth', effects=fx(meters={'CREW_TRUST': 2})),
                 ch("I'll be gone before she wakes up.", 'gone'),
                 ch("I had nowhere else to go.", 'nowhere', effects=fx(meters={'CREW_TRUST': 1}))]),
    say('ADA', "Ferro. And who believes a Carter over a Ferro in this city?", id='truth', next='end'),
    say('ADA', "You've been gone before she woke up for eight years.", id='gone', next='end'),
    say('ADA', "...No. I suppose you didn't.", id='nowhere', next='end'),
    say('ADA', "Silence. That's your answer to everything, Desmond.", id='sil', next='end'),
    say('ADA', "One night. Couch. And Desmond - she heard the sirens. She's sitting up waiting to see if it's you.", id='end',
        effects=fx(['CH5_ADA_TALK'])),
)

lucy = seq(
    ('LUCY', "The radio said you killed a policeman."),
    say('DEZ', "...", choices=[
        ch("I didn't, Lucy. I swear it on your mother.", 'swear', effects=fx(meters={'CREW_TRUST': 2})),
        ch("The radio says a lot of things.", 'radio'),
        ch("What do you think?", 'think', effects=fx(meters={'CREW_TRUST': 1}))]),
    say('LUCY', "Aunt Ada says you used to swear on things a lot.", id='swear', next='board'),
    say('LUCY', "The radio also said England is at war. Is that a lie too?", id='radio', next='board'),
    say('LUCY', "...I think you look tired. And old.", id='think', next='board'),
    say('LUCY', "You can't sleep anyway with the rain. Aunt Ada kept your chessboard. I've been practicing.", id='board',
        effects=fx(['CH5_LUCY_TALK'])),
)

morning = seq(
    ('NARRATOR', "Morning. The rain stopped. Somebody put a blanket over him in the night."),
    say('ADA', "Your friend Mo telephoned the store downstairs. Julian has a car at the river. The police got a 'tip' the Carter gang left for Chicago.",
        branch=[{'if': {'flag': 'LUCY_CHESS'}, 'next': 'chess'}]),
    say('ADA', "Go out the back. Don't wake her.", next='end'),
    say('LUCY', "(from the hallway) Dad- ...Dez. Same time tomorrow?", id='chess'),
    say('DEZ', "...Same time tomorrow.", effects=fx(meters={'CREW_TRUST': 2}), next='end'),
    say('NARRATOR', "He doesn't come back tomorrow. He comes back four months later.", id='end'),
)

write('missions', 'ch05', {'ch5_dragnet': dragnet, 'ch5_ada': apartment})
write('dialogue', 'ch05', {'ch5_ada': ada, 'ch5_lucy': lucy, 'ch5_morning': morning})
