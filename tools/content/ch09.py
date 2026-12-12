"""Chapter 9 - Lakeshore (July 1941, Julian). Case the Ferro casino; the Ferro accountant knows Julian's secret."""
from kit import Map, seq, say, ch, fx, npc, enemy, prop, write

m = Map(36, 22, ';')
m.fill(1, 17, 34, 4, '.')                       # Lakeshore Drive sidewalk
m.fill(1, 16, 34, 1, '#')
m.fill(16, 16, 4, 1, ';')                       # front entrance
m.room(1, 1, 9, 7, ',')                         # cashier's cage / vault office
m.put(5, 7, ';')
m.room(27, 1, 8, 7, ',')                        # Sal's back office (where Lisk works)
m.put(30, 7, ';')
m.fill(34, 12, 1, 2, ';')                       # service door (east)
m.puts('L', (12, 3), (24, 3), (12, 12), (24, 12))
casino = {
    'title': 'The Lakeshore Casino', 'district': 'Lakeshore', 'radioDate': '1941-07-17', 'ambient': 0.25, 'music': 'swing',
    'map': m.rows(),
    'party': [{'id': 'julian', 'x': 18, 'y': 18, 'weapons': [], 'melee': 'none'}],
    'npcs': [
        npc('croupier', 'CROUPIER', 14, 8, cast='croupier', dialogue='ch9_croupier', once=True, face=90),
        npc('singer', 'SINGER', 30, 10, cast='singer', dialogue='ch9_singer', once=True),
        npc('pat1', 'CROUPIER', 20, 6, cast='patron'), npc('pat2', 'CROUPIER', 22, 11, cast='patron'),
        npc('pat3', 'CROUPIER', 9, 12), npc('pat4', 'CROUPIER', 26, 14),
        npc('guard1', 'THUG', 6, 9, cast='thug', face=0), npc('guard2', 'THUG', 31, 9, cast='thug', face=180),
        npc('guard3', 'THUG', 17, 15, cast='thug', face=270),
        npc('lisk', 'LISK', 30, 4, cast='lisk', dialogue='ch9_lisk', once=True, face=270, **{'if': {'flag': 'CH9_CASED'}}),
    ],
    'props': [prop('roulette', 13, 6, True), prop('roulette', 21, 6, True), prop('cards', 13, 11, True), prop('cards', 21, 11, True),
              prop('bar', 2, 13, True), prop('bar', 5, 13, True), prop('piano', 32, 12, True), prop('plant', 11, 14), prop('plant', 25, 14),
              prop('safe', 2, 2, True), prop('desk', 31, 3, True)],
    'interactables': [
        {'id': 'vault', 'x': 5, 'y': 8, 'label': "Study the cashier's cage", 'once': True, 'effects': fx(['CH9_VAULT']),
         'bark': {'speaker': 'JULIAN', 'text': "Mosler safe, two-key lock, one guard who shifts his weight every ninety seconds. Noted."}},
        {'id': 'service', 'x': 33, 'y': 12, 'label': 'Check the service door', 'once': True, 'effects': fx(['CH9_EXIT']),
         'bark': {'speaker': 'JULIAN', 'text': "Service corridor to the kitchen and the stairwell. A way in. A way out."}},
        {'id': 'stairs', 'x': 26, 'y': 2, 'prop': 'poster', 'label': 'Upstairs stairwell', 'once': True, 'effects': fx(['CH9_STAIRS']),
         'bark': {'speaker': 'JULIAN', 'text': "One stairwell to the roof. Narrow. One man could hold it a long time."}},
        {'id': 'roulette', 'x': 14, 'y': 5, 'label': 'Put ten dollars on black', 'once': True, 'effects': fx(money=-10),
         'bark': {'speaker': 'CROUPIER', 'text': 'Red, twenty-one. The house thanks you, sir.'}},
    ],
    'triggers': [{'x': 1, 'y': 1, 'w': 34, 'h': 20, 'if': [{'flag': 'CH9_VAULT'}, {'flag': 'CH9_EXIT'}, {'flag': 'CH9_GUARDS'}],
                  'once': True, 'effects': fx(['CH9_CASED']),
                  'bark': {'speaker': 'JULIAN', 'text': "That's the layout. Time to go before someone recognizes Morrow's bookkeeper."}}],
    'barks': [
        {'speaker': 'JULIAN', 'text': "Sal Ferro's casino. Morrow wants it measured. Exits, cage, guards. I'm just a man who likes roulette.", 'delay': 900},
        {'when': {'flag': 'CH9_CASED'}, 'speaker': 'LISK', 'text': "Mr. Price! Join me in the office a moment. I insist.", 'delay': 2500},
    ],
    'objectives': [
        {'text': "Study the cashier's cage (west)", 'until': 'CH9_VAULT'},
        {'text': 'Find another way out (east)', 'until': 'CH9_EXIT'},
        {'text': 'Count the guards (ask the croupier)', 'until': 'CH9_GUARDS'},
        {'text': "Someone wants a word in Sal's office", 'until': 'CH9_DONE'},
    ],
    'completeOn': 'CH9_DONE',
}

croupier = seq(
    ('CROUPIER', "Place your bets, sir. Or are you just admiring the felt?"),
    say('JULIAN', "Busy night. Sal must keep a lot of men around for a room this size.",
        choices=[ch("(Tip him twenty.) Humor me.", 'tip', effects=fx(money=-20)),
                 ch("I'm a nervous man. I like to know who's protecting me.", 'nervous')]),
    say('CROUPIER', "Six on the floor, two on the cage, Nicky's boys upstairs when he's in. Which is too often, if you ask me.", id='tip',
        next='end'),
    say('CROUPIER', "Enough of them, sir. Six. Eight on Saturdays. Place your bets.", id='nervous', next='end'),
    say('JULIAN', "(Six on the floor. Upstairs when Nicky's in.)", id='end', effects=fx(['CH9_GUARDS'])),
)

singer = seq(
    ('SINGER', "You don't dance, you don't drink, you don't gamble. What are you, a G-man?"),
    say('JULIAN', "Accountant.", choices=[ch("Worse, I'm afraid.", 'a'), ch("(Smile.) Something like that.", 'b')]),
    say('SINGER', "Ha. Then you'll love Mr. Lisk. He counts the money in back. Counts everything. People too.", id='a', end=True),
    say('SINGER', "Careful, honey. Walls have ears here. Ferro ears.", id='b', end=True),
)

lisk = seq(
    ('LISK', "Victor Lisk. I keep the Ferro books, as you keep Morrow's. We're colleagues, practically."),
    say('NARRATOR', "Lisk slides a photograph across the desk. Julian and a tall man in a gray coat, outside the Hotel Wexler. A Tuesday."),
    ('LISK', "Agent Walter Haines. Federal Bureau of Investigation. Room 512. Every Tuesday for three years. You're a creature of habit, Mr. Price."),
    say('JULIAN', "(Breathe. Don't blink.)",
        timeout={'seconds': 7, 'next': 'sil', 'effects': fx(['LISK_KNOWS'])},
        choices=[ch("What do you want, Lisk?", 'want', effects=fx(['LISK_KNOWS'])),
                 ch("(Put two hundred dollars on the desk.)", 'pay', effects=fx(['LISK_KNOWS', 'LISK_PAID'], money=-200)),
                 ch("Show that to Sal and I'll show Morrow where you live.", 'threat', effects=fx(['LISK_KNOWS', 'LISK_THREATENED']))]),
    say('LISK', "Nothing. Yet. Knowledge appreciates, Mr. Price. Like a good bond.", id='want', next='end'),
    say('LISK', "Generous. It buys you my silence until Christmas, perhaps. After that we renegotiate.", id='pay', next='end'),
    say('LISK', "Threats. From a bookkeeper. How charming. The photograph has copies, of course.", id='threat', next='end'),
    say('LISK', "Nothing to say? Wise. Silence is the only thing in this city that isn't for sale. Almost.", id='sil', next='end'),
    say('LISK', "Run along. Tell Mr. Morrow the roulette wheels are honest. They're not.", id='end'),
    say('NARRATOR', "Lisk keeps the original. Somewhere in the Ferro office, Julian's secret now has a price tag.", effects=fx(['CH9_DONE'])),
)

write('missions', 'ch09', {'ch9_casino': casino})
write('dialogue', 'ch09', {'ch9_croupier': croupier, 'ch9_singer': singer, 'ch9_lisk': lisk})
