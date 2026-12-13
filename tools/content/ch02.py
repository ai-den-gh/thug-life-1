"""Chapter 2 - The Bookkeeper (July 1939, Julian). Stealth break-in at the Ferro office; the twist."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- Morrow sends Julian (Olive Branch office, day) ----------------
m = Map(16, 10, ',')
brief = {
    'title': 'The Olive Branch - upstairs office', 'district': 'Little Calabria', 'radioDate': '1939-07-04',
    'ambient': 0.2, 'music': 'piano', 'map': m.rows(),
    'party': [{'id': 'julian', 'x': 8, 'y': 7, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('morrow', 'MORROW', 8, 2, cast='morrow', dialogue='ch2_morrow', once=True, face=90)],
    'props': [prop('desk', 7, 3, True), prop('safe', 13, 1, True), prop('plant', 1, 1), prop('ledger', 3, 2)],
    'barks': [{'speaker': 'JULIAN', 'text': 'Ledgers, cigars and fear. The smell of this office.', 'delay': 900}],
    'objectives': [{'text': 'See what Mr. Morrow wants', 'until': 'CH2_BRIEFED'}],
    'completeOn': 'CH2_BRIEFED',
}

morrow = seq(
    ('MORROW', "Julian. Sit. You know what a skim is?"),
    ('JULIAN', "It's my profession, Mr. Morrow. Officially I call it 'accounting'."),
    ('MORROW', "Somebody's skimming my numbers in the Flats. Sal Ferro's office on Tannery Street has a ledger that says who."),
    ('MORROW', "Go in tonight. Copy it. Don't take it. Sal can't know we know."),
    say('JULIAN', "Why me? You have men who break things for a living.",
        choices=[ch("(Agree.) Tonight, then.", 'ok'),
                 ch("This isn't bookkeeping, Gus.", 'push', effects=fx(meters={'CREW_TRUST': 1})),
                 ch("What's my cut?", 'cut', effects=fx(money=50))]),
    say('MORROW', "Because my men can't read. You can. Go.", id='ok', next='end'),
    say('MORROW', "It's whatever I say it is, Julian. That's what working for me means.", id='push', next='end'),
    say('MORROW', "Fifty now. Your life later. Go.", id='cut', next='end'),
    say('MORROW', "And Julian? Come back with that ledger or don't come back.", id='end',
        effects=fx(['CH2_BRIEFED'])),
)

# ---------------- The break-in (Ferro office, Tannery Street, night) ----------------
m = Map(34, 20, '_')
m.fill(1, 1, 32, 3, '=')                 # Tannery Street
m.fill(1, 4, 32, 1, '.')
m.room(4, 6, 14, 9, ':')                 # warehouse floor
m.room(17, 6, 12, 9, ',')                # office
m.fill(17, 9, 1, 2, ',')                 # opening between warehouse and office
m.room(28, 6, 5, 6, ',')                 # Sal's private room (the safe)
m.puts('D', (28, 8), (10, 14))            # lockable doors
m.fill(29, 12, 4, 2, '#')                # sealed pocket
m.puts('c', (7, 8), (8, 8), (12, 12), (6, 12), (14, 9), (20, 10), (24, 10))  # cover in the office too
m.puts('L', (6, 4), (16, 4), (26, 4))
m.fill(1, 16, 32, 3, '_')                # back alley
office = {
    'title': 'Ferro Bros. Trucking - Tannery Street, The Flats', 'district': 'The Flats', 'radioDate': '1939-07-04',
    'ambient': 0.6, 'fog': True, 'music': 'piano', 'stealth': {'loudFlag': 'CH2_LOUD', 'alarmFlag': 'CH2_ALARM'},
    'medkits': 1, 'map': m.rows(),
    'party': [{'id': 'julian', 'x': 3, 'y': 17, 'weapons': ['silencedPistol'], 'melee': 'blackjack'}],
    'doors': [
        {'x': 10, 'y': 14, 'lockpick': 2.5, 'openFlag': 'CH2_INSIDE', 'lockedText': 'Back door. Pick the lock (hold E).'},
        {'x': 28, 'y': 8, 'lockpick': 2.0, 'lockedText': "Sal's room. Pick the lock (hold E)."},
    ],
    'interactables': [
        {'id': 'ledger', 'x': 30, 'y': 9, 'prop': 'safe', 'label': 'Crack the safe and copy the ledger', 'hold': 4.0,
         'only': 'julian', 'if': {'notFlag': 'CH2_COPIED'}, 'effects': fx(['CH2_COPIED'], meters={'CREW_TRUST': 1})},
        {'id': 'carbon', 'x': 20, 'y': 7, 'prop': 'desk', 'label': 'Take a spare carbon sheet', 'if': {'notFlag': 'CH2_CARBON'},
         'effects': fx(['CH2_CARBON']), 'bark': {'speaker': 'JULIAN', 'text': 'One copy for Morrow. And one... just in case.'}},
        {'id': 'mk', 'x': 5, 'y': 13, 'pickup': 'medkit'},
        {'id': 'am', 'x': 25, 'y': 13, 'pickup': 'ammo'},
        {'id': 'phone', 'x': 22, 'y': 13, 'prop': 'phone', 'label': 'Listen in on the phone', 'once': True, 'dialogue': 'ch2_phone'},
    ],
    'enemies': [
        enemy('ferro', 12, 10, patrol=[[12, 10], [12, 13], [6, 13], [6, 10]]),
        enemy('ferro', 22, 8, patrol=[[22, 8], [26, 8], [26, 13], [22, 13]]),
        enemy('thug', 19, 12, facing=0),
        enemy('ferro', 14, 2, patrol=[[3, 2], [30, 2]]),
        enemy('thugBlackjack', 22, 17, patrol=[[18, 17], [30, 17]]),
        enemy('ferroTommy', 31, 7, facing=0),
        enemy('ferro', 32, 4, group='reinforce', when={'flag': 'CH2_ALARM'}, delay=5000, role='flanker'),
        enemy('ferroTommy', 1, 4, group='reinforce', when={'flag': 'CH2_ALARM'}, delay=6000),
        enemy('ferro', 32, 17, group='reinforce', when={'flag': 'CH2_ALARM'}, delay=7000),
    ],
    'triggers': [
        {'x': 1, 'y': 16, 'w': 3, 'h': 3, 'if': {'flag': 'CH2_COPIED'}, 'once': True, 'effects': fx(['CH2_ESCAPED'])},
    ],
    'barks': [
        {'speaker': 'JULIAN', 'text': 'Back door, lockpick, safe. Q to read the room. Nobody needs to die tonight.', 'delay': 600},
        {'when': {'flag': 'CH2_INSIDE'}, 'speaker': 'JULIAN', 'text': 'Blackjack from behind is quiet. Bodies are not.', 'delay': 200},
        {'when': {'flag': 'CH2_ALARM'}, 'speaker': 'THUG', 'text': "Somebody's in the office! Call Nicky!", 'delay': 0},
        {'when': {'flag': 'CH2_COPIED'}, 'speaker': 'JULIAN', 'text': 'Got it. Every page. Now back the way I came.', 'delay': 0},
    ],
    'objectives': [
        {'text': 'Pick the back door lock', 'until': 'CH2_INSIDE'},
        {'text': "Get into Sal's room and copy the ledger", 'until': 'CH2_COPIED'},
        {'text': 'Slip back out to the alley', 'until': 'CH2_ESCAPED'},
    ],
    'surrender': {'spare': fx(meters={'CREW_TRUST': 1}), 'execute': fx(meters={'MO_HOPE': -2})},
    'completeOn': 'CH2_ESCAPED',
}

phone = seq(
    ('NICKY', "...yeah, I don't care what Sal says. The Carter guy's out. Morrow's got him running collections again."),
    ('NICKY', "So we make a mess on Morrow's streets and let Carter's name catch it. Easy."),
    ('JULIAN', "(Nicky Ferro. Charming as ever.)", ),
    say('JULIAN', "(...Noted.)", effects=fx(['HEARD_NICKY_PLAN'])),
)

# ---------------- The twist: Hotel Wexler, room 512 ----------------
m = Map(14, 9, ',')
wexler = {
    'title': 'Hotel Wexler, room 512 - Tuesday, 11 PM', 'district': 'Lakeshore', 'radioDate': '1939-07-04',
    'ambient': 0.45, 'rain': True, 'music': 'piano', 'map': m.rows(),
    'party': [{'id': 'julian', 'x': 3, 'y': 6, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('haines', 'HAINES', 9, 3, cast='haines', dialogue='ch2_haines', once=True, face=180)],
    'props': [prop('bed', 10, 5, True), prop('table', 8, 2, True), prop('plant', 1, 1), prop('phone', 12, 1)],
    'barks': [{'speaker': 'JULIAN', 'text': 'Room 512. Every Tuesday. I hate Tuesdays.', 'delay': 900}],
    'objectives': [{'text': 'Meet the man by the window', 'until': 'CH2_DONE'}],
    'completeOn': 'CH2_DONE',
}

haines = seq(
    ('HAINES', "You're late, Mr. Price."),
    ('JULIAN', "Sal Ferro employs a man who walks the alley every four minutes. I had to wait for him to finish a cigarette."),
    ('HAINES', "Do you have it?"),
    say('NARRATOR', "Julian takes a second set of carbon pages out of his coat. The copy he didn't mention to Morrow."),
    ('HAINES', "Ferro's books and Morrow's books in the same month. You're a productive man."),
    say('JULIAN', "You said if I gave you a year, the twenty years would go away.",
        choices=[ch("I want it in writing.", 'writing'),
                 ch("These men are dangerous, Haines. One of them just got out after eight years for Morrow.", 'dez',
                    effects=fx(['TOLD_HAINES_DEZ'], meters={'CREW_TRUST': -2})),
                 ch("(Say nothing. Hand it over.)", 'silent')]),
    say('HAINES', "Writing is how informants get killed, Mr. Price. My word is better.", id='writing', next='end'),
    say('HAINES', "Desmond Carter. I read the file. He's either your problem or your way out. Find out which.", id='dez', next='end'),
    say('HAINES', "Good. You're learning.", id='silent', next='end'),
    say('HAINES', "Same time next Tuesday. And Price? Don't make friends in there. It makes this harder.", id='end'),
    ('JULIAN', "I don't have friends, Agent Haines. I have ledgers."),
    say('NARRATOR', "Julian Price has been an FBI informant since March 1938.",
        effects=fx(['CH2_DONE', 'MET_HAINES'])),
)

write('missions', 'ch02', {'ch2_brief': brief, 'ch2_office': office, 'ch2_wexler': wexler})
write('dialogue', 'ch02', {'ch2_morrow': morrow, 'ch2_phone': phone, 'ch2_haines': haines})
