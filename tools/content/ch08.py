"""Chapter 8 - Number 158 (October 1940, Mo / Dez). Draft registration; the lottery; a hardship deferment."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- Registration day, P.S. 31 gym ----------------
m = Map(26, 14, ':')
m.fill(1, 10, 24, 3, '.')
m.fill(1, 9, 24, 1, '#')
m.fill(11, 9, 4, 1, ':')
board = {
    'title': 'Registration Day - P.S. 31 gymnasium, Oct 16 1940', 'district': 'Brick Row', 'radioDate': '1940-10-16',
    'ambient': 0.15, 'music': 'swing', 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 12, 'y': 11, 'weapons': [], 'melee': 'none'},
              {'id': 'dez', 'x': 14, 'y': 11, 'weapons': [], 'melee': 'none'}],
    'npcs': [
        npc('clerk', 'DRAFT', 12, 2, cast='draftclerk', dialogue='ch8_register', once=True, face=90),
        npc('lena', 'LENA', 22, 11, cast='lena', dialogue='ch8_lena', once=True, face=180, **{'if': {'flag': 'CH8_REGISTERED'}}),
        npc('man1', 'DOCKHAND', 6, 5, cast='dockhand'), npc('man2', 'DOCKHAND', 18, 5),
        npc('kid', 'KID', 3, 11),
    ],
    'props': [prop('desk', 11, 3, True), prop('table', 5, 3, True), prop('table', 17, 3, True), prop('poster', 8, 1), prop('poster', 16, 1)],
    'barks': [
        {'speaker': 'MO', 'text': "Every man twenty-one to thirty-five. Sixteen million guys signing up today, Dez. Sixteen MILLION.", 'delay': 900},
        {'speaker': 'DEZ', 'text': "TAB if you want me to do the talking. You won't.", 'delay': 4200},
    ],
    'objectives': [{'text': 'Register at the desk (as Mo)', 'until': 'CH8_REGISTERED'}, {'text': 'Lena is waiting outside', 'until': 'CH8_DONE'}],
    'completeOn': 'CH8_DONE',
}

register = seq(
    ('DRAFT', "Name, age, address, employer."),
    ('MO', "Marco Rossi. Twenty-one. 14 Water Street. Employer is... uh. Shipping. General shipping."),
    ('DRAFT', "Dependents?"),
    ('MO', "My ma. Rosa. Her laundry burned down in May. I help out."),
    ('DRAFT', "Sign here. Your serial number's on the card. Lottery's the twenty-ninth. Next."),
    say('DEZ', "(Mo is staring at the card like it's a train ticket.)",
        choices=[ch("(Dez) Army'll make a man out of you, kid. Better than what I'm making.", 'encourage', effects=fx(meters={'MO_HOPE': 6})),
                 ch("(Dez) Don't get excited. They'll hand you a rifle and a grave.", 'mock', effects=fx(meters={'MO_HOPE': -6})),
                 ch("(Dez) Whatever happens, I'm proud of you for signing.", 'proud', effects=fx(meters={'MO_HOPE': 4, 'CREW_TRUST': 2}))]),
    say('MO', "You think so? Me? In a uniform? Lena would faint.", id='encourage', next='end'),
    say('MO', "...Yeah. Yeah, I guess. Forget it.", id='mock', next='end'),
    say('MO', "...You're gonna make me cry in a gymnasium, Dez.", id='proud', next='end'),
    say('MO', "Serial number one-five-eight. Easy to remember.", id='end', effects=fx(['CH8_REGISTERED'])),
)

lena = seq(
    ('LENA', "Well? Are you a soldier yet?"),
    ('MO', "I'm a number. One-fifty-eight. If they pull it, I go for a year. Maybe more if things get bad over there."),
    say('LENA', "Do you want to go?",
        choices=[ch("Part of me does. To be something. Not Morrow's errand boy.", 'yes', effects=fx(meters={'MO_HOPE': 4})),
                 ch("I want to stay right here with you.", 'stay', effects=fx(meters={'MO_HOPE': 2})),
                 ch("I don't know what I want, Lena.", 'idk')]),
    say('LENA', "Then if they call you, you go. And you write me every single week, Marco Rossi.", id='yes', next='end'),
    say('LENA', "That's sweet. And it's not an answer.", id='stay', next='end'),
    say('LENA', "Nobody does. That's why they invented lotteries.", id='idk', next='end'),
    say('NARRATOR', "She fixes his collar, which didn't need fixing.", id='end', effects=fx(['CH8_DONE', 'CH8_LENA'])),
)

# ---------------- Lottery night, Rosa's kitchen ----------------
m = Map(18, 11, ';')
lottery = {
    'title': "Rosa's kitchen - Tuesday, Oct 29 1940", 'district': 'The Docks', 'radioDate': '1940-10-29', 'radioTicker': True,
    'ambient': 0.25, 'music': 'swing', 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 4, 'y': 8, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('mo', 'MO', 9, 4, character='mo', dialogue='ch8_mo', face=90),
             npc('rosa', 'ROSA', 14, 3, cast='rosa', dialogue='ch8_rosa', once=True, face=180)],
    'props': [prop('table', 8, 5, True), prop('plant', 1, 1), prop('barrel', 16, 8, True)],
    'interactables': [
        {'id': 'cards', 'x': 10, 'y': 6, 'prop': 'cards', 'label': 'Play five-card draw with Mo', 'minigame': 'poker',
         'if': {'notFlag': 'POKER_MO'}},
        {'id': 'radio', 'x': 16, 'y': 2, 'prop': 'record', 'label': 'Turn up the lottery broadcast', 'dialogue': 'ch8_lottery',
         'if': {'flag': 'CH8_ROSA', 'notFlag': 'CH8_DRAWN'}},
    ],
    'barks': [{'speaker': 'MO', 'text': "They're drawing numbers out of a fishbowl in Washington. A FISHBOWL, Dez.", 'delay': 900}],
    'objectives': [
        {'text': '(Optional) Poker with Mo while you wait', 'until': 'POKER_MO'},
        {'text': 'Say hello to Rosa', 'until': 'CH8_ROSA'},
        {'text': 'Turn up the radio for the drawing', 'until': 'CH8_DRAWN'},
    ],
    'completeOn': 'CH8_DRAWN',
    'onComplete': {'dialogue': 'ch8_after'},
}

mo = seq(('MO', "Deal me in, Dez. I need something to do with my hands or I'm gonna chew the table."))

rosa8 = seq(
    ('ROSA', "Desmond. You're in my kitchen. You'll eat."),
    say('DEZ', "Rosa. ...Thank you. For the new machines - the shop looks good.",
        branch=[{'if': {'flag': 'CH7_GOT_CASH'}, 'next': 'cash'}]),
    say('ROSA', "Rebuilding takes time. Marco works too much. For Gus Morrow.", next='end'),
    say('ROSA', "Four hundred dollars appeared in my mailbox. I didn't ask. I don't want to know.", id='cash'),
    say('ROSA', "...Thank you.", effects=fx(meters={'CREW_TRUST': 2}), next='end'),
    say('ROSA', "Turn up the radio. I want to hear them say my son's number so I can hate the man who says it.", id='end',
        effects=fx(['CH8_ROSA'])),
)

draw = seq(
    ('RADIO', "...from the Departmental Auditorium in Washington. The Secretary of War, Mr. Stimson, is blindfolded and reaches into the bowl..."),
    ('RADIO', "He hands the capsule to the President. And the President reads the first number of the first peacetime draft in American history-"),
    ('STIMSON', "The first number is... one. Five. Eight."),
    ('NARRATOR', "Nobody in the kitchen moves."),
    ('MO', "That's me. That's - Dez. That's ME. First number in the whole country."),
    say('ROSA', "No.", effects=fx(['CH8_DRAWN', 'MO_NUMBER_158'])),
)

after = seq(
    ('ROSA', "He can't go. Who works? Who pays? The shop is half built and I have nobody."),
    ('DEZ', "There's a hardship deferment. A dependent mother with no other income. A year, maybe."),
    say('MO', "Ma... if they'd take me... I'd be somebody. Not a numbers runner. A soldier.",
        choices=[ch("(Dez) We'll file for the deferment. One year. Then you decide, not Morrow.", 'defer',
                    effects=fx(['MO_DEFERRED'], meters={'MO_HOPE': 4, 'CREW_TRUST': 2})),
                 ch("(Dez) Forget the army. You've got a future with us.", 'stay',
                    effects=fx(['MO_DEFERRED'], meters={'MO_HOPE': -6})),
                 ch("(Dez) Your mother's right, kid. Stay with her.", 'ma',
                    effects=fx(['MO_DEFERRED'], meters={'MO_HOPE': 1}))]),
    say('MO', "One year. And then I decide. ...Okay. Okay, Dez.", id='defer', next='end'),
    say('MO', "...Sure. A future. With Gus Morrow. Sure.", id='stay', next='end'),
    say('MO', "Yeah. Yeah, Ma. I'm staying.", id='ma', next='end'),
    say('NARRATOR', "November 1940: the Port Ashby board grants Marco Rossi a one-year hardship deferment.", id='end'),
)

write('missions', 'ch08', {'ch8_board': board, 'ch8_lottery': lottery})
write('dialogue', 'ch08', {'ch8_register': register, 'ch8_lena': lena, 'ch8_mo': mo, 'ch8_rosa': rosa8,
                           'ch8_lottery': draw, 'ch8_after': after})
