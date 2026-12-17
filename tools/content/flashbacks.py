"""Flashbacks: two short playable memories, unlocked from the title screen as the story reaches them.

1929 - Stickball on Brick Row: Dez, the kid Mo and the new boy Julian become brothers.
1930 - The First Job: Dez lifts a crate off a Ferro truck for Gus Morrow, with the kid along as lookout.
Both come before 1931, when Dez goes to Ashby State (see cinematics.md).
"""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- 1929: Stickball on Brick Row ----------------
m = Map(32, 18, '_')
m.fill(1, 1, 30, 3, '=')                     # Brick Row itself
m.fill(1, 4, 30, 2, '.')                     # the sidewalk and the stoops
m.room(2, 7, 9, 8, ':')                      # the Carters' building
m.room(12, 7, 8, 6, ';')                     # the candy store
m.fill(21, 7, 10, 10, '_')                   # the back lot
m.puts('c', (23, 9), (27, 12), (24, 14))
m.puts('L', (6, 5), (16, 5), (26, 5))
m.fill(6, 7, 1, 1, '.')                      # Carters' door gap
m.fill(15, 7, 1, 1, '.')                     # candy store door gap
stickball = {
    'title': 'Brick Row, summer of 1929', 'district': 'Brick Row', 'flashback': True,
    'ambient': 0.0, 'music': 'piano', 'map': m.rows(),
    'party': [
        {'id': 'dez', 'x': 4, 'y': 5, 'weapons': [], 'melee': 'fists'},
        {'id': 'mo', 'x': 9, 'y': 5, 'weapons': [], 'melee': 'fists', 'joinFlag': 'FB1_MO'},
    ],
    'npcs': [
        npc('mo_kid', 'MO', 9, 5, character='mo', dialogue='fb1_mo', once=True, face=180, **{'if': {'notFlag': 'FB1_MO'}}),
        npc('julian_kid', 'JULIAN', 27, 15, character='julian', dialogue='fb1_julian', once=True, face=-90, **{'if': {'flag': 'CLEARED_bullies'}}),
    ],
    'props': [prop('barrel', 22, 8, True), prop('bench', 29, 10, True)],
    'enemies': [
        enemy('thug', 25, 13, group='bullies', facing=90, when={'flag': 'FB1_MO'}, delay=200),
        enemy('thug', 28, 13, group='bullies', facing=90, when={'flag': 'FB1_MO'}, delay=400),
        enemy('thug', 26, 11, group='bullies', facing=90, when={'flag': 'FB1_MO'}, delay=600),
    ],
    'barks': [
        {'speaker': 'NARRATOR', 'text': 'Brick Row, 1929. Before the crash. Before Ashby State.', 'delay': 400},
        {'speaker': 'DEZ', 'text': "The Rossi kid's on his stoop. He'll know where the stickball game went.", 'delay': 3200},
        {'when': {'flag': 'FB1_MO'}, 'speaker': 'MO', 'text': "Flats boys got the new guy cornered in the back lot. Come on, Dez!", 'delay': 300},
        {'when': {'flag': 'CLEARED_bullies'}, 'speaker': 'DEZ', 'text': 'Hey. Four-eyes. You alright?', 'delay': 500},
    ],
    'objectives': [
        {'text': 'Find Mo on his stoop', 'until': 'FB1_MO'},
        {'text': 'Run the Flats kids out of the back lot', 'until': 'CLEARED_bullies'},
        {'text': 'See to the new kid', 'until': 'FB1_DONE'},
    ],
    'completeOn': 'FB1_DONE',
}
fb1_mo = seq(
    ('MO', "Dez! Where you been? The game's off. Couple of Flats kids came by."),
    ('MO', "They got the new guy from the watch shop. The one with the glasses and the big words. Dragged him round the back."),
    say('DEZ', "Three of them?",
        choices=[ch("Then it's two of us. Come on.", 'go'), ch("He's not from the Row. Not our business.", 'no')]),
    say('MO', "Since when do you care where a guy's from? Come on.", id='no', next='go'),
    say('MO', "Right behind you.", id='go', effects=fx(['FB1_MO'])),
)
fb1_julian = seq(
    ('JULIAN', "I had them. Statistically. Three on one is only a three-to-one disadvantage."),
    ('MO', "You had a bloody nose is what you had."),
    ('DEZ', "What's your name?"),
    ('JULIAN', "Julian. Julian Price. My father fixes watches on Fulton Street. I keep his books."),
    ('DEZ', "Dez Carter. This is Mo. Nobody touches you on the Row again. Swear it, Mo."),
    ('MO', "I swear it. Brothers. Spit on it."),
    ('JULIAN', "That's unhygienic... Fine. Brothers."),
    say('NARRATOR', "They spat, and shook, and that was that. Ten years later, nobody remembered the game. Everybody remembered the promise.", effects=fx(['FB1_DONE'])),
)

# ---------------- 1930: The First Job ----------------
m = Map(34, 20, '_')
m.fill(1, 1, 32, 2, '~')                     # the river
m.fill(1, 3, 32, 2, ':')                     # the pier
m.room(4, 7, 12, 8, '_')                     # the Ferro warehouse
m.fill(9, 14, 2, 1, '_')                     # its loading door
m.fill(18, 9, 6, 3, '=')                     # the truck's bay
m.puts('c', (6, 9), (7, 9), (13, 11), (20, 14), (26, 8), (28, 13), (17, 6), (30, 10))
m.puts('L', (8, 5), (20, 5), (30, 5))
m.fill(1, 17, 32, 2, '.')                    # the street out
first_job = {
    'title': 'Pier 4, The Docks - October 1930', 'district': 'The Docks', 'flashback': True,
    'ambient': 0.55, 'fog': True, 'music': 'piano', 'stealth': {'loudFlag': 'FB2_LOUD', 'alarmFlag': 'FB2_SPOTTED'},
    'map': m.rows(),
    'party': [
        {'id': 'dez', 'x': 3, 'y': 17, 'weapons': [], 'melee': 'fists'},
        {'id': 'mo', 'x': 5, 'y': 17, 'weapons': [], 'melee': 'fists'},
    ],
    'interactables': [
        {'id': 'crate', 'x': 21, 'y': 10, 'prop': 'barrel', 'label': 'Lift a crate of Canadian whiskey', 'hold': 2.0,
         'if': {'notFlag': 'FB2_CRATE'}, 'effects': fx(['FB2_CRATE']),
         'bark': {'speaker': 'MO', 'text': "Heavy. That's the good stuff. Now walk, don't run."}},
    ],
    'enemies': [
        enemy('ferro', 14, 5, patrol=[[3, 5], [30, 5]]),
        enemy('thug', 25, 11, patrol=[[25, 11], [25, 15], [30, 15], [30, 11]]),
        enemy('thugBlackjack', 10, 12, facing=-90),
        enemy('ferro', 31, 17, group='chase', when={'flag': 'FB2_SPOTTED'}, delay=2500),
        enemy('thug', 1, 3, group='chase', when={'flag': 'FB2_SPOTTED'}, delay=3500),
    ],
    'triggers': [
        {'x': 1, 'y': 17, 'w': 3, 'h': 2, 'if': {'flag': 'FB2_CRATE'}, 'once': True, 'effects': fx(['FB2_OUT'])},
    ],
    'barks': [
        {'speaker': 'NARRATOR', 'text': "October 1930. Prohibition had three more years to live, and the Ferros had a truck to unload.", 'delay': 400},
        {'speaker': 'DEZ', 'text': "One crate off the truck and back out to the street. Stay behind me, kid, and stay out of their sight.", 'delay': 4200},
        {'when': {'flag': 'FB2_SPOTTED'}, 'speaker': 'MO', 'text': "They made us! Run, Dez!", 'delay': 100},
    ],
    'objectives': [
        {'text': 'Lift a crate from the Ferro truck', 'until': 'FB2_CRATE'},
        {'text': 'Get it back out to the street', 'until': 'FB2_OUT'},
    ],
    'completeOn': 'FB2_OUT',
    'onComplete': {'dialogue': 'fb2_end'},
}
fb2_end = seq(
    ('MO', "Twelve bottles! What's Mr. Morrow pay for twelve bottles, Dez?"),
    ('DEZ', "Enough for your ma's rent. And enough for him to know my name."),
    ('MO', "That a good thing?"),
    ('NARRATOR', "Dez didn't answer. A year later he went to Ashby State for Gus Morrow, and never said a word about why."),
)

write('missions', 'flashbacks', {'fb_stickball': stickball, 'fb_first_job': first_job})
write('dialogue', 'flashbacks', {'fb1_mo': fb1_mo, 'fb1_julian': fb1_julian, 'fb2_end': fb2_end})
