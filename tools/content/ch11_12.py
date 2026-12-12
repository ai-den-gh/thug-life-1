"""Chapter 11 - Greetings (Nov 1941, Mo) and Chapter 12 - Morrow's Table (Dec 5 1941, Dez)."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ================= CHAPTER 11 =================
m = Map(18, 11, ';')
notice = {
    'title': "Rosa's kitchen - November 1941", 'district': 'The Docks', 'radioDate': '1941-11-15', 'ambient': 0.2,
    'music': 'swing', 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 4, 'y': 8, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('rosa', 'ROSA', 9, 3, cast='rosa', dialogue='ch11_rosa', once=True, face=90, **{'if': {'flag': 'CH11_READ'}})],
    'props': [prop('table', 8, 4, True), prop('plant', 1, 1), prop('barrel', 16, 8, True)],
    'interactables': [
        {'id': 'letter', 'x': 10, 'y': 5, 'prop': 'clue', 'label': 'The letter from the draft board', 'dialogue': 'ch11_letter',
         'if': {'notFlag': 'CH11_READ'}},
    ],
    'barks': [{'speaker': 'MO', 'text': "A year goes fast. Ma left the letter on the table. She hasn't opened it. She's waiting for me.", 'delay': 900}],
    'objectives': [{'text': 'Open the letter', 'until': 'CH11_READ'}, {'text': 'Talk to Ma', 'until': 'CH11_ROSA'}],
    'completeOn': 'CH11_ROSA',
}

letter = seq(
    ('NARRATOR', "ORDER TO REPORT FOR INDUCTION. The President of the United States, to Marco Rossi. GREETING:"),
    ('NARRATOR', "You are hereby ordered to report to Union Station, Port Ashby, at 7:00 PM, Sunday, December 7, 1941."),
    say('MO', "Greeting. They say 'greeting'. Like a birthday card.",
        branch=[{'if': {'meter': 'MO_HOPE', 'gte': 60}, 'next': 'hope'}]),
    say('MO', "...Sunday. December seventh. That's three weeks. That's nothing.", effects=fx(['CH11_READ']), end=True),
    say('MO', "Sunday. December seventh. ...I'm actually going. I'm actually gonna be something.", id='hope', effects=fx(['CH11_READ'])),
)

rosa = seq(
    ('ROSA', "So. It's Sunday?"),
    ('MO', "Seven o'clock. Union Station."),
    say('ROSA', "Your father went to France in 1918. He came back. He always said the army was the only place nobody cared whose son you were.",
        choices=[ch("I'm scared, Ma.", 'scared', effects=fx(meters={'MO_HOPE': 3})),
                 ch("Maybe I don't go. Maybe Dez needs me here.", 'dez', effects=fx(meters={'MO_HOPE': -5})),
                 ch("I'll make you proud, Ma. I swear.", 'proud', effects=fx(meters={'MO_HOPE': 4}))]),
    say('ROSA', "Good. Scared men come home. Brave ones don't.", id='scared', next='end'),
    say('ROSA', "Desmond Carter needs a lot of things. He doesn't need you dying for them.", id='dez', next='end'),
    say('ROSA', "You already do, you stupid boy. You already do.", id='proud', next='end'),
    say('ROSA', "Go see your friends. And that Kowalski girl - take her dancing. Don't tell her goodbye in a kitchen.", id='end'),
    ('NARRATOR', "She takes a record from the shelf. Glenn Miller. Still in its paper sleeve."),
    say('ROSA', "I bought it for your birthday. Give it to her instead. A girl should have something to play while she waits.",
        effects=fx(['CH11_ROSA', 'GIFT_LENA'])),
)

m = Map(30, 12, '.')
m.fill(1, 1, 28, 3, '#')
m.fill(1, 8, 28, 3, '=')
m.puts('L', (5, 4), (14, 4), (23, 4))
goodbyes = {
    'title': 'Brick Row - goodbyes', 'district': 'Brick Row', 'radioDate': '1941-11-15', 'ambient': 0.35, 'music': 'blues',
    'map': m.rows(),
    'party': [{'id': 'mo', 'x': 2, 'y': 6, 'weapons': [], 'melee': 'none'}],
    'npcs': [
        npc('dez', 'DEZ', 12, 5, character='dez', dialogue='ch11_dez', once=True, face=180),
        npc('julian', 'JULIAN', 20, 5, character='julian', dialogue='ch11_julian', once=True, face=180,
            **{'if': {'notFlag': 'JULIAN_ON_RUN'}}),
        npc('lucy', 'LUCY', 26, 4, cast='lucy', dialogue='ch11_lucy', once=True, face=180),
    ],
    'props': [prop('bench', 8, 4), prop('newsstand', 17, 4, True), prop('barrel', 28, 6, True)],
    'triggers': [{'x': 27, 'y': 4, 'w': 2, 'h': 4, 'if': {'flag': 'CH11_DEZ'}, 'once': True, 'effects': fx(['CH11_BYES'])}],
    'objectives': [{'text': 'Tell Dez', 'until': 'CH11_DEZ'}, {'text': '(Optional) Say goodbye to the others', 'until': 'CH11_BYES'},
                   {'text': 'Head east to the Ballroom', 'until': 'CH11_BYES'}],
    'completeOn': 'CH11_BYES',
}

dezbye = seq(
    ('MO', "Got my letter. Sunday. Seven o'clock. Union Station."),
    ('DEZ', "...Sunday."),
    say('DEZ', "(Dez looks at him for a long time.)",
        choices=[ch("(Dez) Good. Get on that train and don't look back.", 'go', effects=fx(meters={'MO_HOPE': 6})),
                 ch("(Dez) We'll talk about it. Gus has a job Sunday.", 'job', effects=fx(['MO_KNOWS_SUNDAY_JOB'], meters={'MO_HOPE': -6})),
                 ch("(Dez) Your old man would be proud. I am.", 'proud', effects=fx(meters={'MO_HOPE': 5, 'CREW_TRUST': 2}))]),
    say('MO', "Don't look back. Okay. I can do that. Maybe.", id='go', next='end'),
    say('MO', "A job? Sunday? ...What job, Dez?", id='job'),
    say('DEZ', "Forget I said it.", next='end'),
    say('MO', "Aw, don't. Don't do that to me on Brick Row in broad daylight.", id='proud', next='end'),
    say('DEZ', "Come here, kid.", id='end', effects=fx(['CH11_DEZ'])),
)

julbye = seq(
    ('JULIAN', "Private Rossi. It has a ring."),
    ('MO', "You think they'll let me drive a tank?"),
    say('JULIAN', "I think they'll let you peel potatoes and you'll make it sound like Gettysburg.",
        effects=fx(meters={'MO_HOPE': 2, 'CREW_TRUST': 1})),
    ('JULIAN', "Write to me. I'll correct your spelling and send it back."),
)

lucybye = seq(
    ('LUCY', "Uncle Dez says you're going to the army. Are you going to shoot Hitler?"),
    ('MO', "I'm gonna try, kid. Personally."),
    say('LUCY', "Good. Here. It's a drawing of you. In a helmet. The helmet's too big because your head is big.",
        effects=fx(['LUCY_DRAWING'], meters={'MO_HOPE': 2})),
)

m = Map(28, 16, ';')
m.fill(8, 4, 12, 8, ',')
m.puts('L', (3, 3), (24, 3), (3, 12), (24, 12))
ballroom = {
    'title': 'The Lakeshore Ballroom - Saturday night', 'district': 'Lakeshore', 'radioDate': '1941-11-15', 'ambient': 0.25,
    'music': 'swing', 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 13, 'y': 13, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('lena', 'LENA', 13, 7, cast='lena', dialogue='ch11_lena', face=270),
             npc('singer', 'SINGER', 13, 2, cast='singer'),
             npc('c1', 'CROUPIER', 9, 5), npc('c2', 'CROUPIER', 18, 5), npc('c3', 'CROUPIER', 10, 10), npc('c4', 'CROUPIER', 17, 10)],
    'props': [prop('piano', 20, 1, True), prop('table', 2, 7, True), prop('table', 24, 7, True), prop('bar', 2, 14, True)],
    'interactables': [
        {'id': 'dance', 'x': 14, 'y': 8, 'label': 'Dance with Lena', 'minigame': 'dance', 'if': {'flag': 'CH11_LENA', 'notFlag': 'DANCED_LENA'}},
        {'id': 'record', 'x': 22, 'y': 14, 'prop': 'record', 'label': 'Give Lena the Glenn Miller record', 'once': True,
         'if': {'flag': 'GIFT_LENA'}, 'effects': fx(meters={'MO_HOPE': 3}),
         'bark': {'speaker': 'LENA', 'text': '"In the Mood." Marco. You remembered.'}},
    ],
    'objectives': [{'text': 'Find Lena', 'until': 'CH11_LENA'}, {'text': 'Dance with her', 'until': 'DANCED_LENA'}],
    'completeOn': 'DANCED_LENA',
    'onComplete': {'dialogue': 'ch11_after'},
}

lenad = seq(
    ('LENA', "You're late. You're always late. Are you going to be late for the army?"),
    say('MO', "Lena... the letter came. Sunday. Seven o'clock.",
        choices=[ch("Will you wait for me?", 'wait', effects=fx(meters={'MO_HOPE': 4})),
                 ch("Maybe I don't have to go. I've got friends who could fix it.", 'fix', effects=fx(meters={'MO_HOPE': -6})),
                 ch("Dance with me first. Talk later.", 'dance', effects=fx(meters={'MO_HOPE': 2}))]),
    say('LENA', "Ask me after the dance. If you step on my feet, the answer's no.", id='wait', next='end'),
    say('LENA', "Friends like Gus Morrow? Marco. That's not a way out. That's the other way in.", id='fix', next='end'),
    say('LENA', "The first smart thing you've said all year.", id='dance', next='end'),
    say('NARRATOR', "The band starts 'In the Mood'.", id='end', effects=fx(['CH11_LENA'])),
)

after = seq(
    ('LENA', "Not bad, Rossi. Not bad at all."),
    ('MO', "So? Will you wait?"),
    say('LENA', "I'll be on the platform Sunday at seven. Be ON that train, Marco. Promise me.",
        choices=[ch("I promise.", 'p', effects=fx(['PROMISED_LENA'], meters={'MO_HOPE': 5})),
                 ch("...I'll try.", 't', effects=fx(meters={'MO_HOPE': -2}))]),
    say('LENA', "Then I'll wait. As long as it takes.", id='p', end=True),
    say('LENA', "Trying isn't promising. ...But I'll be there anyway.", id='t', end=True),
)

# ================= CHAPTER 12 =================
m = Map(20, 12, ',')
table = {
    'title': "The Olive Branch - Morrow's table", 'district': 'Little Calabria', 'radioDate': '1941-12-05', 'ambient': 0.4,
    'snow': True, 'music': 'blues', 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 9, 'y': 10, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('morrow', 'MORROW', 9, 3, cast='morrow', dialogue='ch12_morrow', once=True, face=90),
             npc('g1', 'GOON', 4, 3, cast='goon', face=0), npc('g2', 'GOON', 15, 3, cast='goon', face=180),
             npc('brennan', 'BRENNAN', 13, 7, cast='brennan', dialogue='ch12_brennan', once=True)],
    'props': [prop('table', 7, 4, True), prop('table', 10, 4, True), prop('piano', 17, 1, True), prop('plant', 1, 1)],
    'objectives': [{'text': 'Sit at Morrow\'s table', 'until': 'CH12_PLAN'}],
    'completeOn': 'CH12_PLAN',
    'onComplete': {'dialogues': [{'if': {'flag': 'PLAN_WITH_HAINES'}, 'id': 'ch12_haines'}]},
}

morrow12 = seq(
    ('MORROW', "Sit, Desmond. The long table. Like a family dinner."),
    ('MORROW', "Sunday night, Sal Ferro counts the week at the Lakeshore Casino. His whole family in one room. We end the Ferros Sunday."),
    say('MORROW', "And after... we deal with the rat.",
        branch=[{'if': {'flag': 'JULIAN_ON_RUN'}, 'next': 'onrun'}, {'if': {'choice': 'C3', 'eq': 'BURY'}, 'next': 'bury'}]),
    say('MORROW', "I have my suspicions. I'll know Sunday who flinches.", next='offer'),
    say('MORROW', "Julian is hiding at the casino. Sal took him in. Two birds, Desmond. One night.", id='onrun', next='offer'),
    say('MORROW', "You never found him, did you? Pity. I'll find him myself. I always do.", id='bury', next='offer'),
    say('MORROW', "I'm sixty-four. My heart is bad. I need a man to sit in this chair after me. A man who doesn't flinch.", id='offer'),
    say('MORROW', "The Outfit, Desmond. The city. Your debt is nothing. You'd own the debts of everyone else.",
        choices=[ch("I'm in. Sunday night.", 'in', effects=fx(['DEZ_ACCEPTED_OUTFIT'], meters={'CREW_TRUST': -3})),
                 ch("I just want my debt paid, Gus.", 'debt'),
                 ch("Keep the chair. And keep Mo out of Sunday. He's got a train.", 'mo', effects=fx(['DEZ_PROTECTS_MO'], meters={'MO_HOPE': 3}))]),
    say('MORROW', "Good. Good. I knew eight years bought me something.", id='in', next='end'),
    say('MORROW', "Paid in full Sunday night. In blood or in money. Your choice.", id='debt', next='end'),
    say('MORROW', "The Rossi boy goes where I say. ...But for you, Desmond, I'll consider it.", id='mo', next='end'),
    say('MORROW', "Sunday. Nine o'clock. The casino.", id='end', effects=fx(['CH12_PLAN'])),
)

brennan = seq(
    ('BRENNAN', "Carter. The department will be very busy Sunday night. Very busy somewhere else. Gus pays well for busy."),
    ("DEZ", "Still selling the badge by the hour, Lieutenant?"),
    ('BRENNAN', "Everybody sells something. You sold eight years."),
)

haines12 = seq(
    ('NARRATOR', "Later. A diner on the Lakeshore. Julian and a tall man in a gray coat are already in the back booth."),
    ('HAINES', "Mr. Carter. Your friend says you can put Gus Morrow and Sal Ferro in one room, with witnesses, on Sunday."),
    ('DEZ', "Sunday night. The casino. I walk in, you walk in behind me. Nobody shoots. Everybody goes in the wagon."),
    ('HAINES', "And in exchange, three names disappear from my files. Carter, Price, Rossi."),
    ('JULIAN', "Mo can't be there, Dez. If he's in that casino when it goes wrong - and it always goes wrong -"),
    say('DEZ', "His train leaves at seven. He'll be on it. ...He has to be on it.", effects=fx(['HAINES_DEAL'], meters={'CREW_TRUST': 3})),
)

write('missions', 'ch11_12', {'ch11_notice': notice, 'ch11_goodbyes': goodbyes, 'ch11_ballroom': ballroom, 'ch12_table': table})
write('dialogue', 'ch11_12', {'ch11_letter': letter, 'ch11_rosa': rosa, 'ch11_dez': dezbye, 'ch11_julian': julbye,
                              'ch11_lucy': lucybye, 'ch11_lena': lenad, 'ch11_after': after, 'ch12_morrow': morrow12,
                              'ch12_brennan': brennan, 'ch12_haines': haines12})
