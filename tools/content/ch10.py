"""Chapter 10 - The Rat (September 1941, Dez). Investigation proves Julian is the informant. CHOICE C3."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- Morrow's office: Gus wants the rat ----------------
m = Map(20, 12, ',')
office = {
    'title': 'The Olive Branch - upstairs office', 'district': 'Little Calabria', 'radioDate': '1941-09-11', 'ambient': 0.3,
    'music': 'blues', 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 9, 'y': 9, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('morrow', 'MORROW', 9, 2, cast='morrow', dialogue='ch10_morrow', once=True, face=90)],
    'props': [prop('desk', 8, 3, True), prop('safe', 17, 1, True), prop('plant', 1, 1), prop('lockers', 1, 6, True)],
    'interactables': [
        {'id': 'raids', 'x': 4, 'y': 1, 'prop': 'clue', 'label': 'Newspaper clippings on the wall', 'once': True,
         'if': {'flag': 'CH10_JOB'}, 'effects': fx(['CLUE_RAID_DATES']),
         'bark': {'speaker': 'DEZ', 'text': "Six federal raids this year. Every one hit a place that's in Gus's books."}},
        {'id': 'closet', 'x': 1, 'y': 9, 'prop': 'lockers', 'label': 'Office coat closet', 'once': True,
         'if': {'flag': 'CH10_JOB'}, 'effects': fx(['CLUE_TICKET']),
         'bark': {'speaker': 'DEZ', 'text': "Streetcar transfer in a coat pocket. Lakeshore line. Punched Tuesday, 9 PM."}},
        {'id': 'books', 'x': 14, 'y': 3, 'prop': 'ledger', 'label': 'The ledger desk', 'once': True,
         'if': {'flag': 'CH10_JOB'}, 'effects': fx(['CLUE_BOOKS']),
         'bark': {'speaker': 'DEZ', 'text': "Carbon paper under the blotter. Somebody copies the master ledger. Only one man touches it."}},
    ],
    'barks': [{'speaker': 'DEZ', 'text': 'Gus never calls me up here unless somebody is about to get hurt.', 'delay': 900}],
    'objectives': [
        {'text': 'Talk to Morrow', 'until': 'CH10_JOB'},
        {'text': 'Search the office: clippings, closet, ledger desk', 'until': 'CH10_OFFICE_DONE'},
    ],
    'triggers': [{'x': 1, 'y': 1, 'w': 18, 'h': 10, 'if': [{'flag': 'CLUE_RAID_DATES'}, {'flag': 'CLUE_TICKET'}, {'flag': 'CLUE_BOOKS'}],
                  'once': True, 'effects': fx(['CH10_OFFICE_DONE']),
                  'bark': {'speaker': 'DEZ', 'text': "Tuesdays. Lakeshore line. That's the Hotel Wexler."}}],
    'completeOn': 'CH10_OFFICE_DONE',
}

morrow = seq(
    ('MORROW', "Somebody in my house is talking to the federal government, Desmond. Six raids. Six."),
    ('MORROW', "You did eight years and never said my name. You're the one man I know isn't the rat. So you find him."),
    say('DEZ', "And when I do?",
        choices=[ch("I'll handle it my way.", 'way', effects=fx(meters={'CREW_TRUST': 1})),
                 ch("You'll kill him.", 'kill'),
                 ch("What's it worth, Gus?", 'worth')]),
    say('MORROW', "Your way. As long as your way ends with him in the lake.", id='way', next='end'),
    say('MORROW', "I'll do what I have always done. Protect my family.", id='kill', next='end'),
    say('MORROW', "Your debt. All of it. Gone. Find me the rat and you walk away clean.", id='worth',
        effects=fx(['RAT_BOUNTY']), next='end'),
    say('MORROW', "Start here. My office. Take your time. I'll be at the club.", id='end', effects=fx(['CH10_JOB'])),
)

# ---------------- Hotel Wexler ----------------
m = Map(30, 18, ';')
m.room(18, 1, 11, 8, ',')                       # room 512 (upstairs, abstracted)
m.put(18, 5, 'D')
m.fill(1, 14, 28, 3, '.')
m.fill(1, 13, 28, 1, '#')
m.fill(12, 13, 4, 1, ';')
m.puts('L', (5, 3), (12, 3), (5, 10), (12, 10))
wexler = {
    'title': 'Hotel Wexler, Lakeshore', 'district': 'Lakeshore', 'radioDate': '1941-09-11', 'ambient': 0.3, 'rain': True,
    'music': 'blues', 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 13, 'y': 15, 'weapons': ['m1911'], 'melee': 'fists'}],
    'npcs': [
        npc('clerk', 'CLERK', 6, 2, dialogue='ch10_clerk', once=True, face=90),
        npc('lisk', 'LISK', 10, 9, cast='lisk', dialogue='ch10_lisk', once=True, **{'if': {'flag': 'CLUE_HOTEL'}}),
        npc('guest', 'CROUPIER', 3, 8, cast='patron'),
    ],
    'doors': [{'x': 18, 'y': 5, 'requiresFlag': 'CH10_KEY', 'lockedText': 'Room 512. You need the key from the desk.'}],
    'props': [prop('desk', 5, 3, True), prop('bench', 2, 10), prop('plant', 15, 1), prop('plant', 1, 1), prop('bed', 25, 3, True),
              prop('table', 21, 6, True)],
    'interactables': [
        {'id': 'pen', 'x': 22, 'y': 3, 'prop': 'clue', 'label': 'Something under the bed', 'once': True, 'effects': fx(['CLUE_PEN']),
         'bark': {'speaker': 'DEZ', 'text': 'A fountain pen. Engraved "J.P." ...Julian. No.'}},
        {'id': 'am', 'x': 27, 'y': 7, 'pickup': 'ammo'},
    ],
    'barks': [{'speaker': 'DEZ', 'text': "The Wexler. The kind of hotel where nobody uses their real name.", 'delay': 800}],
    'objectives': [
        {'text': 'Ask the desk clerk about Tuesday guests', 'until': 'CLUE_HOTEL'},
        {'text': "Search room 512", 'until': 'CLUE_PEN'},
        {'text': 'A man in the lobby is waving at you', 'until': 'CLUE_HAINES'},
    ],
    'triggers': [{'x': 1, 'y': 1, 'w': 28, 'h': 16, 'if': [{'flag': 'CLUE_PEN'}, {'flag': 'CLUE_HAINES'}], 'once': True,
                  'effects': fx(['CH10_HOTEL_DONE'])}],
    'completeOn': 'CH10_HOTEL_DONE',
}

clerk = seq(
    ('CLERK', "Help you, sir? We're very discreet here at the Wexler."),
    say('DEZ', "Room 512. Tuesdays. Who books it?",
        choices=[ch("(Slide him a twenty.)", 'pay', effects=fx(money=-20)),
                 ch("(Lean on the desk. Let him see the scars.)", 'lean', effects=fx(meters={'CREW_TRUST': -1}))]),
    say('CLERK', "Mr. J. Fairbanks. Cash, every week, three years. Quiet fellow. Glasses. Here's the key - I'll be in the back.", id='pay',
        next='end'),
    say('CLERK', "F-Fairbanks! J. Fairbanks! Glasses, quiet, pays cash! Take the key, take it-", id='lean', next='end'),
    say('DEZ', "(Glasses. Quiet.)", id='end', effects=fx(['CLUE_HOTEL', 'CH10_KEY'])),
)

liskd = seq(
    ('LISK', "Mr. Carter. Victor Lisk. We've never met, but we have so many friends in common."),
    say('NARRATOR', "Lisk holds up a photograph. A tall man in a gray coat on the Wexler steps."),
    ('LISK', "Agent Walter Haines, FBI. Meets your Mr. Fairbanks upstairs. I'd sell you the other half of this photograph, but I think you can guess who's in it."),
    say('DEZ', "Why give it to me?",
        branch=[{'if': {'flag': 'LISK_PAID'}, 'next': 'paid'}, {'if': {'flag': 'LISK_THREATENED'}, 'next': 'threat'}]),
    say('LISK', "Because a war inside the Morrow Outfit is very good for the Ferro family. Good evening.", next='end'),
    say('LISK', "Your friend paid me to keep quiet until Christmas. I'm keeping quiet. I'm only... pointing.", id='paid', next='end'),
    say('LISK', "Your friend threatened me. I don't care for threats.", id='threat', next='end'),
    say('NARRATOR', "He leaves the photograph on the bench.", id='end', effects=fx(['CLUE_HAINES'])),
)

# ---------------- The confrontation ----------------
m = Map(24, 14, ',')
m.fill(1, 1, 22, 2, ':')
confront = {
    'title': 'The Olive Branch, after closing', 'district': 'Little Calabria', 'radioDate': '1941-09-11', 'ambient': 0.45,
    'music': 'piano', 'map': m.rows(),
    'party': [{'id': 'dez', 'x': 12, 'y': 11, 'weapons': ['m1911'], 'melee': 'fists'}],
    'npcs': [npc('julian', 'JULIAN', 8, 3, character='julian', dialogue='ch10_choice', once=True, face=90),
             npc('mo', 'MO', 18, 6, character='mo')],
    'props': [prop('bar', 3, 1, True), prop('bar', 6, 1, True), prop('bar', 9, 1, True), prop('table', 15, 7, True),
              prop('table', 4, 8, True), prop('piano', 20, 1, True), prop('plant', 1, 12)],
    'barks': [{'speaker': 'DEZ', 'text': "Julian's at the bar doing the night's count, like always. Mo's stacking chairs. Gus is upstairs.", 'delay': 900}],
    'objectives': [{'text': 'Talk to Julian', 'until': 'CH10_DONE'}],
    'completeOn': 'CH10_DONE',
}

choice = seq(
    ('JULIAN', "Dez. You look like a man holding a bad hand."),
    say('NARRATOR', "Dez puts the pen on the bar. Then the photograph. Then the streetcar transfer."),
    ('JULIAN', "...Ah."),
    say('DEZ', "(This is the choice. Mo is twenty feet away. Gus is upstairs.)",
        choices=[
            ch("(Shout up the stairs) GUS! Get down here! Your bookkeeper's been singing to the FBI!", 'accuse',
               effects=fx(c3='ACCUSE', meters={'CREW_TRUST': -12, 'MO_HOPE': -5})),
            ch("(Quietly) Outside. Now. You're going to tell me everything.", 'confront', effects=fx(c3='CONFRONT')),
            ch("(Drop the evidence in the stove.) ...Pour me a drink, Julian.", 'bury',
               effects=fx(c3='BURY', meters={'CREW_TRUST': 4})),
        ]),
    # ACCUSE
    say('MORROW', "(from upstairs) ...Julian. Don't move, Julian.", id='accuse'),
    ('MO', "Dez - what - Julian? JULIAN?"),
    ('JULIAN', "I'm sorry, Mo."),
    say('NARRATOR', "Julian is out the kitchen door before Morrow's men reach the bottom of the stairs. Two shots in the alley. Both miss.", next='end_accuse'),
    say('MORROW', "You did right, Desmond. Now he's mine. Wherever he runs, he's mine.", id='end_accuse',
        effects=fx(['CH10_DONE', 'JULIAN_ON_RUN'])),
    # CONFRONT
    say('NARRATOR', "The alley. Rain. Julian lights a cigarette with steady hands.", id='confront',
        branch=[{'if': {'flag': 'JULIAN_CONFESSED'}, 'next': 'confess'}]),
    ('JULIAN', "Fairbanks is a friend from the bank days. We play chess on Tuesdays. The pen? I lose pens everywhere, Dez."),
    ('JULIAN', "Lisk is a Ferro. He'd photograph his mother if Sal paid him. You're going to trust Victor Lisk over me?"),
    say('DEZ', "...", timeout={'seconds': 5, 'next': 'lie_end'},
        choices=[ch("I don't know who to trust anymore.", 'lie_end'), ch("Get out of my sight.", 'lie_end')]),
    say('NARRATOR', "Julian walks away. He doesn't look back. Dez knows he just watched a man lie to him, and that he can't prove it.",
        id='lie_end', effects=fx(['CH10_DONE'])),
    say('JULIAN', "...Three years ago Haines caught me cooking the books. Twenty years, or I talk.", id='confess'),
    ('JULIAN', "I gave him everything. He swore he only wanted Morrow. Then I met you. And Mo. And somewhere I started... lying to Haines instead of to you."),
    ('JULIAN', "Haines is going to take Morrow down whether we like it or not. If we help him on our terms, all three of us walk."),
    ('DEZ', "You're asking me to rat on Gus Morrow. The man I did eight years for."),
    ('JULIAN', "I'm asking you to let the eight years be enough, Dez."),
    say('DEZ', "...We do it together. And Mo never gets near it. Not ever.",
        effects=fx(['CH10_DONE', 'PLAN_WITH_HAINES'], meters={'CREW_TRUST': 8, 'MO_HOPE': 3})),
    # BURY
    say('JULIAN', "...You burned it.", id='bury'),
    ('DEZ', "Whatever you're into, you stop. You end it. And you never give me a reason to find that stuff again."),
    say('JULIAN', "I... yes. Thank you, Desmond. I don't know what else to say.",
        effects=fx(['CH10_DONE'])),
)

write('missions', 'ch10', {'ch10_office': office, 'ch10_wexler': wexler, 'ch10_confront': confront})
write('dialogue', 'ch10', {'ch10_morrow': morrow, 'ch10_clerk': clerk, 'ch10_lisk': liskd, 'ch10_choice': choice})
