"""Chapter 6 - Two Masters (January 1940, Julian). Steal Morrow's master ledger. CHOICE C1."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- Haines in the snow ----------------
m = Map(24, 14, '.')
m.fill(1, 5, 22, 4, '_')
m.puts('L', (4, 4), (12, 4), (20, 4), (8, 9), (16, 9))
park = {
    'title': 'Lakeshore Park, January', 'district': 'Lakeshore', 'radioDate': '1940-01-15', 'ambient': 0.5, 'snow': True,
    'music': 'piano', 'map': m.rows(),
    'party': [{'id': 'julian', 'x': 2, 'y': 7, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('haines', 'HAINES', 15, 6, cast='haines', dialogue='ch6_haines', once=True, face=180)],
    'props': [prop('bench', 14, 4), prop('bench', 6, 9), prop('plant', 21, 2), prop('plant', 2, 11)],
    'barks': [{'speaker': 'JULIAN', 'text': 'Fourteen degrees and he wants to meet in a park. Federal men have no blood.', 'delay': 900}],
    'objectives': [{'text': 'Meet Haines on the bench', 'until': 'CH6_ORDERS'}],
    'completeOn': 'CH6_ORDERS',
}

haines = seq(
    ('HAINES', "Washington is tired of carbon copies, Mr. Price. They want the master ledger. Morrow's own book. The one in his safe."),
    ('JULIAN', "That book has every cop, alderman and judge he owns. It also has the crew's names. Dez. Mo. Mine."),
    ('HAINES', "Then it's a very valuable book."),
    say('JULIAN', "If that ledger goes into evidence, men I... work with go to prison for the rest of their lives.",
        choices=[ch("They're not part of the deal, Haines.", 'deal', effects=fx(meters={'CREW_TRUST': 2})),
                 ch("Fine. I'll get it.", 'fine'),
                 ch("What if the book I bring you is... incomplete?", 'forge', effects=fx(['CH6_HINTED_FORGE']))]),
    say('HAINES', "There is no deal except the one where you don't do twenty years. Remember that.", id='deal', next='end'),
    say('HAINES', "Good man.", id='fine', next='end'),
    say('HAINES', "Then I'd find out, Mr. Price. Eventually. I'd find out.", id='forge', next='end'),
    say('HAINES', "Morrow hosts the aldermen Friday night. The office will be empty. The safe will not.", id='end',
        effects=fx(['CH6_ORDERS'])),
)

# ---------------- The Olive Branch after hours ----------------
m = Map(32, 20, ',')
m.fill(1, 1, 30, 1, '#')
m.room(1, 11, 12, 8, ':')                     # kitchen
m.room(20, 1, 11, 9, ',')                     # Morrow's office
m.puts('D', (20, 5), (6, 11))
m.fill(13, 1, 1, 10, '#')                     # wall between dining room and the stairs corridor
m.put(13, 7, ',')
m.puts('L', (8, 6), (16, 14), (26, 14))
vault = {
    'title': 'The Olive Branch, after hours', 'district': 'Little Calabria', 'radioDate': '1940-01-15', 'ambient': 0.58,
    'snow': True, 'music': 'piano', 'stealth': {'loudFlag': 'CH6_LOUD', 'alarmFlag': 'CH6_ALARM'}, 'medkits': 1,
    'map': m.rows(),
    'party': [{'id': 'julian', 'x': 3, 'y': 16, 'weapons': ['silencedPistol'], 'melee': 'blackjack'}],
    'doors': [
        {'x': 6, 'y': 11, 'lockpick': 1.5, 'openFlag': 'CH6_IN_DINING', 'lockedText': 'Kitchen door. Pick it (hold E).'},
        {'x': 20, 'y': 5, 'lockpick': 3.0, 'openFlag': 'CH6_IN_OFFICE', 'lockedText': "Morrow's office. Pick it (hold E)."},
    ],
    'interactables': [
        {'id': 'safe', 'x': 28, 'y': 2, 'prop': 'safe', 'label': "Open Morrow's safe (you know the combination)", 'hold': 3.0,
         'only': 'julian', 'if': {'notFlag': 'CH6_LEDGER'}, 'effects': fx(['CH6_LEDGER'])},
        {'id': 'photo', 'x': 23, 'y': 2, 'prop': 'poster', 'label': 'Photo on the wall', 'once': True,
         'bark': {'speaker': 'JULIAN', 'text': 'Gus Morrow and the Mayor, 1936. Both smiling. Only one of them should be.'}},
        {'id': 'mk', 'x': 11, 'y': 13, 'pickup': 'medkit'},
        {'id': 'am', 'x': 15, 'y': 2, 'pickup': 'ammo'},
    ],
    'props': [prop('table', 4, 4, True), prop('table', 9, 4, True), prop('table', 4, 8, True), prop('table', 9, 8, True),
              prop('bar', 15, 18, True), prop('piano', 28, 17, True), prop('desk', 24, 4, True),
              prop('barrel', 2, 12, True), prop('lockers', 10, 12, True)],
    'enemies': [
        enemy('goon', 7, 6, patrol=[[3, 6], [11, 6], [11, 9], [3, 9]]),
        enemy('goon', 17, 10, patrol=[[16, 3], [16, 16], [28, 16]]),
        enemy('goonShotgun', 25, 7, facing=180),
        enemy('goon', 22, 13, patrol=[[22, 13], [29, 13]]),
        enemy('goon', 5, 15, patrol=[[3, 13], [10, 17]]),
        enemy('goonTommy', 30, 18, group='backup', when={'flag': 'CH6_ALARM'}, delay=5000),
        enemy('goon', 14, 18, group='backup', when={'flag': 'CH6_ALARM'}, delay=6000, role='flanker'),
    ],
    'triggers': [{'x': 1, 'y': 15, 'w': 3, 'h': 3, 'if': {'flag': 'CH6_LEDGER'}, 'once': True, 'effects': fx(['CH6_OUT'])}],
    'barks': [
        {'speaker': 'JULIAN', 'text': "Morrow's men. I eat lunch with these men. Let's not find out how they feel about me.", 'delay': 700},
        {'when': {'flag': 'CH6_ALARM'}, 'speaker': 'GOON', 'text': "The bookkeeper?! Mr. Morrow's gonna want to talk to you, Julian.", 'delay': 0},
        {'when': {'flag': 'CH6_LEDGER'}, 'speaker': 'JULIAN', 'text': 'The master ledger. Two hundred pages of everybody. Out through the kitchen.', 'delay': 0},
    ],
    'objectives': [
        {'text': 'Get through the kitchen into the club', 'until': 'CH6_IN_DINING'},
        {'text': "Get into Morrow's office", 'until': 'CH6_IN_OFFICE'},
        {'text': 'Take the master ledger from the safe', 'until': 'CH6_LEDGER'},
        {'text': 'Leave the way you came in', 'until': 'CH6_OUT'},
    ],
    'surrender': {'spare': fx(meters={'CREW_TRUST': 1}), 'execute': fx(meters={'CREW_TRUST': -2})},
    'completeOn': 'CH6_OUT',
}

# ---------------- Julian's apartment: the choice ----------------
m = Map(16, 10, ':')
choice = {
    'title': "Julian's apartment, 3 AM", 'district': 'Lakeshore', 'radioDate': '1940-01-15', 'ambient': 0.45, 'snow': True,
    'music': 'piano', 'map': m.rows(),
    'party': [{'id': 'julian', 'x': 3, 'y': 6, 'weapons': [], 'melee': 'none'}],
    'interactables': [
        {'id': 'desk', 'x': 9, 'y': 3, 'prop': 'ledger', 'label': 'The master ledger', 'dialogue': 'ch6_choice',
         'if': {'notFlag': 'CH6_CHOSEN'}},
        {'id': 'piano', 'x': 13, 'y': 1, 'prop': 'piano', 'label': 'Piano', 'once': True,
         'bark': {'speaker': 'JULIAN', 'text': 'Father played this every Sunday until the bank closed. Then he never played again.'}},
        {'id': 'door', 'x': 1, 'y': 8, 'label': 'Go meet Haines', 'if': {'flag': 'CH6_CHOSEN'}, 'dialogue': 'ch6_handoff'},
    ],
    'props': [prop('bed', 12, 6, True), prop('plant', 1, 1), prop('desk', 8, 3, True)],
    'objectives': [{'text': 'Decide what goes to Haines', 'until': 'CH6_CHOSEN'}, {'text': 'Meet Haines', 'until': 'CH6_DONE'}],
    'completeOn': 'CH6_DONE',
}

decide = seq(
    ('NARRATOR', "Two hundred pages. Every payoff, every alderman. And on page 141: 'D. Carter - $4,000. M. Rossi - runner. J. Price - books.'"),
    ('JULIAN', "Haines wants the real thing. Haines can tell the real thing. Probably."),
    ('JULIAN', "Or I copy every page by hand until sunrise and leave three names out. Forge Gus Morrow's handwriting. For a con, it's a beautiful one."),
    say('JULIAN', "(This is the choice. There's no taking it back.)",
        choices=[ch("Give Haines the REAL ledger. Every name. Save yourself.", 'real',
                    effects=fx(['CH6_CHOSEN'], meters={'CREW_TRUST': -10}, choices={'C1': 'REAL'})),
                 ch("FORGE it. Leave out Dez, Mo and yourself.", 'forged',
                    effects=fx(['CH6_CHOSEN'], meters={'CREW_TRUST': 10}, choices={'C1': 'FORGED'}))]),
    say('JULIAN', "Twenty years is a long time. They'd understand. They'd do the same. ...Wouldn't they?", id='real', end=True),
    say('NARRATOR', "He writes until his hand cramps. Gus Morrow's loops. Gus Morrow's slant. Three names that were never there.", id='forged'),
    say('JULIAN', "Huh. I made a choice for someone other than myself. How strange.", end=True),
)

handoff = seq(
    ('HAINES', "Mr. Price. On time, for once."),
    say('NARRATOR', "Julian hands over the ledger.", branch=[{'if': {'choice': 'C1', 'eq': 'FORGED'}, 'next': 'forged'}]),
    say('HAINES', "...Every name. Good. You've done your country a service, whatever else you've done.", next='end'),
    say('HAINES', "Hm. Morrow's hand is shakier than I remembered.", id='forged'),
    ('JULIAN', "He's sixty-four. Ledgers don't age well either."),
    say('HAINES', "Mm. Washington will be pleased.", next='end'),
    say('HAINES', "One more year, Price. Then you're free.", id='end', effects=fx(['CH6_DONE'])),
)

write('missions', 'ch06', {'ch6_park': park, 'ch6_vault': vault, 'ch6_choice': choice})
write('dialogue', 'ch06', {'ch6_haines': haines, 'ch6_choice': decide, 'ch6_handoff': handoff})
