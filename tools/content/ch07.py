"""Chapter 7 - The Ferro Boys (May 1940, Mo). Rosa's laundry burns; revenge raid; spare or kill a young Ferro."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

# ---------------- The ashes ----------------
m = Map(20, 12, ';')
m.fill(1, 1, 18, 2, ':')
ashes = {
    'title': 'Rossi Hand Laundry - the morning after', 'district': 'The Docks', 'radioDate': '1940-05-10', 'ambient': 0.35,
    'fog': True, 'music': 'swing', 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 10, 'y': 9, 'weapons': [], 'melee': 'none'}],
    'npcs': [npc('rosa', 'ROSA', 5, 4, cast='rosa', dialogue='ch7_rosa', once=True, face=0),
             npc('dez', 'DEZ', 15, 8, character='dez', dialogue='ch7_dez', once=True, face=180, **{'if': {'flag': 'CH7_ROSA'}})],
    'props': [prop('barrel', 3, 2, True), prop('barrel', 16, 2, True), prop('table', 8, 4, True), prop('lockers', 1, 1, True)],
    'interactables': [
        {'id': 'can', 'x': 12, 'y': 3, 'prop': 'clue', 'label': 'Kerosene can', 'once': True, 'effects': fx(['CH7_CAN']),
         'bark': {'speaker': 'MO', 'text': '"FERRO BROS. TRUCKING" stenciled on the side. They didn\'t even try to hide it.'}},
        {'id': 'sign', 'x': 2, 'y': 9, 'prop': 'poster', 'label': 'The shop sign', 'once': True,
         'bark': {'speaker': 'MO', 'text': '"ROSSI HAND LAUNDRY - EST. 1922." Pop painted it. It\'s half ash now.'}},
    ],
    'barks': [{'speaker': 'MO', 'text': 'Everything smells like smoke. The whole street.', 'delay': 900}],
    'objectives': [{'text': 'Find Ma', 'until': 'CH7_ROSA'}, {'text': 'Talk to Dez', 'until': 'CH7_GO'}],
    'completeOn': 'CH7_GO',
}

rosa = seq(
    ('ROSA', "Eighteen years. Your father's machines. The Pellegrino wedding linens. All of it."),
    ('MO', "It was the Ferros, Ma. Because of the pier. Because of me."),
    say('ROSA', "Marco. Look at me. Whatever you're about to do - your father would not want it.",
        choices=[ch("They burned your shop, Ma. Somebody has to answer for it.", 'angry', effects=fx(meters={'MO_HOPE': -2})),
                 ch("I'm not gonna do anything stupid. I promise.", 'promise', effects=fx(meters={'MO_HOPE': 1})),
                 ch("(Hold her.)", 'hold', effects=fx(meters={'MO_HOPE': 2}))]),
    say('ROSA', "And then they burn the house. And then they bury my son. That is how this goes.", id='angry', next='end'),
    say('ROSA', "You promised your father you'd take care of me. This is how. Remember.", id='promise', next='end'),
    say('ROSA', "...My boy. My stupid, good boy.", id='hold', next='end'),
    say('ROSA', "Desmond is outside. Go. Go before I change my mind about him.", id='end', effects=fx(['CH7_ROSA'])),
)

dez = seq(
    ('DEZ', "Ferro warehouse in the rail yards. Nicky keeps the kerosene there. The men who did this drink there after."),
    say('DEZ', "Your mother asked me not to take you. I'm asking you what you want.",
        choices=[ch("I want them to pay. All of them.", 'all', effects=fx(meters={'MO_HOPE': -3})),
                 ch("I want the ones who did it. Nobody else.", 'some', effects=fx(meters={'MO_HOPE': 2, 'CREW_TRUST': 1})),
                 ch("I want Ma to have a shop again.", 'shop', effects=fx(meters={'MO_HOPE': 3}))]),
    say('DEZ', "Revenge doesn't fill up, kid. It just gets hungrier. ...But I'm driving.", id='all', next='end'),
    say('DEZ', "That's a man's answer. Okay.", id='some', next='end'),
    say('DEZ', "Then we take Nicky's cash box too. Insurance money the Ferros owe her.", id='shop',
        effects=fx(['CH7_CASHBOX']), next='end'),
    say('DEZ', "Get in the truck.", id='end', effects=fx(['CH7_GO'])),
)

# ---------------- The rail yard ----------------
m = Map(40, 22, '_')
for y in (3, 7, 17):                                # rail lines
    m.fill(1, y, 38, 1, '=')
m.room(14, 9, 16, 7, ':')                           # warehouse
m.puts(':', (14, 12))   # side entrance
m.fill(29, 11, 1, 3, ':')                           # big open loading door on the east side
m.room(31, 1, 8, 6, ',')                            # Nicky's office (cash box)
m.put(34, 6, ',')
m.puts('c', (6, 5), (7, 5), (10, 10), (10, 11), (6, 14), (22, 5), (23, 5), (34, 10), (35, 14), (18, 19), (25, 19), (17, 11), (24, 13))
m.puts('L', (4, 9), (12, 8), (30, 8), (12, 16), (37, 16))
yard = {
    'title': 'Ferro rail yard, The Flats', 'district': 'The Flats', 'radioDate': '1940-05-10', 'ambient': 0.55,
    'music': 'swing', 'medkits': 3, 'map': m.rows(),
    'party': [{'id': 'mo', 'x': 2, 'y': 12, 'weapons': ['dualPistols'], 'melee': 'fists'},
              {'id': 'dez', 'x': 2, 'y': 14, 'weapons': ['shotgun', 'thompson'], 'melee': 'fists'}],
    'vehicles': [{'id': 'boxcar1', 'x': 5, 'y': 2, 'w': 6, 'h': 1, 'color': '#6a3a22', 'label': 'FERRO truck'},
                 {'id': 'boxcar2', 'x': 20, 'y': 16, 'w': 6, 'h': 1, 'color': '#6a3a22', 'label': 'delivery'}],
    'interactables': [
        {'id': 'cash', 'x': 36, 'y': 2, 'prop': 'safe', 'label': "Take Nicky's cash box", 'hold': 2.0,
         'if': {'flag': 'CH7_CASHBOX', 'notFlag': 'CH7_GOT_CASH'}, 'effects': fx(['CH7_GOT_CASH'], money=400, meters={'CREW_TRUST': 2})},
        {'id': 'kero', 'x': 20, 'y': 10, 'prop': 'barrel', 'label': 'Kerosene drums (take a Molotov)', 'once': True,
         'effects': fx(items={'molotov': 2}), 'bark': {'speaker': 'MO', 'text': 'Two bottles. G to throw. Let\'s see how they like it.'}},
        {'id': 'mk1', 'x': 3, 'y': 19, 'pickup': 'medkit'}, {'id': 'mk2', 'x': 33, 'y': 19, 'pickup': 'medkit'},
        {'id': 'am1', 'x': 15, 'y': 5, 'pickup': 'ammo'}, {'id': 'am2', 'x': 27, 'y': 14, 'pickup': 'ammo'},
        {'id': 'am3', 'x': 36, 'y': 12, 'pickup': 'ammo'},
    ],
    'enemies': [
        # the front of the yard first; the rest come out of the sheds once those are down
        enemy('ferro', 9, 5, group='yard_front', patrol=[[9, 5], [12, 12]]),
        enemy('thug', 12, 14, group='yard_front'),
        enemy('ferro', 17, 5, group='yard_front'),
        enemy('thugBlackjack', 19, 12, group='yard_front'),
        enemy('ferroTommy', 26, 13, group='yard', when={'flag': 'CLEARED_yard_front'}, delay=1200),
        enemy('ferro', 27, 10, group='yard', when={'flag': 'CLEARED_yard_front'}, delay=1800, role='flanker'),
        enemy('ferro', 34, 9, group='yard', when={'flag': 'CLEARED_yard_front'}, delay=2400),
        enemy('ferro', 30, 12, group='yard', when={'flag': 'CLEARED_yard_front'}, delay=4200),
        enemy('ferro', 33, 15, group='yard', when={'flag': 'CLEARED_yard_front'}, delay=3000),
        enemy('ferro', 35, 4, group='office'),
        enemy('ferro', 38, 19, group='late', when={'flag': 'CLEARED_yard'}, delay=1500, role='flanker'),
        enemy('ferroTommy', 38, 9, group='late', when={'flag': 'CLEARED_yard'}, delay=2500),
        enemy('thug', 1, 4, group='late', when={'flag': 'CLEARED_yard'}, delay=2500),
    ],
    'barks': [
        {'speaker': 'DEZ', 'text': "Warehouse is the middle building. Crates are your friends. Kerosene inside if you want to be poetic.", 'delay': 700},
        {'when': {'flag': 'CLEARED_yard_front'}, 'speaker': 'MO', 'text': 'More of them coming out of the sheds! Reload while you can!', 'delay': 400},
        {'when': {'flag': 'CLEARED_yard'}, 'speaker': 'THUG', 'text': "Carter and the Rossi kid! Nicky said they'd come!", 'delay': 300},
        {'when': {'flag': 'CH7_GOT_CASH'}, 'speaker': 'MO', 'text': "Four hundred bucks. New machines for Ma. Thank you, Nicky.", 'delay': 0},
    ],
    'objectives': [
        {'text': 'Raid the Ferro rail yard', 'until': 'CLEARED_yard'},
        {'text': "(Optional) Take Nicky's cash box from the office", 'until': 'CH7_GOT_CASH'},
        {'text': 'Finish off the Ferro reinforcements', 'until': 'CLEARED_late'},
    ],
    'surrender': {'spare': fx(meters={'MO_HOPE': 3}), 'execute': fx(meters={'MO_HOPE': -6, 'CREW_TRUST': -1})},
    'completeOn': 'CLEARED_late',
    'onComplete': {'dialogue': 'ch7_joey'},
}

joey = seq(
    ('NARRATOR', "Behind the last boxcar, a Ferro gunman is trying to reload with shaking hands. He can't be older than seventeen."),
    ('JOEY', "D-don't! I didn't light it! I just held the can! Nicky made me - he's my cousin, he MAKES me-"),
    ('DEZ', "Your call, Mo. It was your mother's shop."),
    say('MO', "(He held the can.)",
        timeout={'seconds': 6, 'next': 'run', 'effects': fx(['SPARED_JOEY'], meters={'MO_HOPE': 2})},
        choices=[ch("Go home, kid. Find another cousin.", 'spare', effects=fx(['SPARED_JOEY'], meters={'MO_HOPE': 8, 'CREW_TRUST': 2})),
                 ch("(Shoot him.)", 'kill', effects=fx(['KILLED_JOEY'], meters={'MO_HOPE': -10}))]),
    say('JOEY', "...Thank you. Thank you, Mr. Rossi.", id='spare'),
    say('DEZ', "That's harder than pulling the trigger. Remember that you can do it.", next='end'),
    say('NARRATOR', "The gun is very loud in the empty yard.", id='kill'),
    say('DEZ', "...", next='kc'),
    say('MO', "He held the can, Dez. He held the can.", id='kc'),
    say('DEZ', "Yeah. Now you carry it.", next='end'),
    say('NARRATOR', "Mo can't make himself move. The kid scrambles over the boxcar and is gone.", id='run'),
    say('DEZ', "Sometimes not deciding is deciding.", next='end'),
    say('DEZ', "Sirens. Ferro cars on Tannery. Get to the truck - MOVE.", id='end', effects=fx(['CH7_RAID_DONE'])),
)

write('missions', 'ch07', {'ch7_ashes': ashes, 'ch7_yard': yard})
write('dialogue', 'ch07', {'ch7_rosa': rosa, 'ch7_dez': dez, 'ch7_joey': joey})
