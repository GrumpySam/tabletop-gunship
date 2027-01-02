// What the player reads and hears in each mission: why the squad is there, what it is doing, and how it ended. One entry for each kind of goal.
// task: [what, how] for each phase; null shows the distance left. brief: [when, how long, what is said]. voice: the spoken briefing. lost: what to say for each way to lose.
const HOLD = ['Last stand', 'Hold until the pickup arrives'], GUARD = 'Hold them off', KEEP = 'Keep them covered';
const TASK = { insert: ['Squad inbound', 'Cover the landing'], hold: HOLD, board: ['Squad boarding', KEEP], leave: ['Heading home', ''] };
const SAFE = 'Keep your fire away from them once they are out.';
const some = (n, all, one, many) => n === all ? `All ${['', 'one', 'two', 'three', 'four', 'five', 'six'][all]} ${many} are on their way home.` : `${n} of the ${['', 'one', 'two', 'three', 'four', 'five', 'six'][all]} ${many} ${n === 1 ? 'is' : 'are'} on the way home.`;
const living = (sim) => sim.freed.filter((p) => p.alive).length;
const PICKUP = { boat: 'the boat', helicopter: 'the helicopter', convoy: 'the convoy' };
// Where each way out is, in words.
const EXIT = { leader: ['the west end of the runway', 'the east end of the runway'], workers: ['the flats in the north', 'the road in the east'], staff: ['the park in the north', 'the stadium in the west'], crew: ['the western avenue', 'the northern avenue'] };
const out = (L) => `${PICKUP[L.exfil.kind]} at ${EXIT[L.goal][L.sides[1]]}`;
const TALES = {
  radar: {
    task: { ...TASK, move1: ['Reach the enemy radar', null], objective: ['Taking the radar\'s processor', GUARD], move2: ['Get the part out', null] },
    brief: (L) => [[0.8, 6.1, 'New enemy radar in the village. It sees every aircraft we send'], [7, 4.2, 'We take its processor, so we can learn how to blind it'], L.missionKey === 'heloIn' ? [11.3, 7.6, `Hill, walled yard, take the part, blow the radar. Then the boat, south-${L.sides[1]}`] : [11.3, 7.4, `Beach, walled yard, take the part, blow the radar. Then the helicopter, north-${L.sides[1]}`]],
    voice: (L) => ['brief-why', 'brief-what', L.missionKey === 'heloIn' ? 'brief-helo' : 'brief-boat'],
    go: 'We need that radar in one piece until we have the part', there: 'objective', careful: ['careful', 'Watch your fire! We need that radar whole'], taken: ['taken', 'We have the part. Charges are set'],
    home: () => 'We have the part from their new radar, and the radar is scrap.',
  },
  prisoners: {
    task: { ...TASK, move1: ['Reach the prisoners', null], objective: ['Opening the cells', GUARD], move2: ['Bring the prisoners out', null], board: ['Squad and prisoners boarding', KEEP] },
    brief: (L) => [[0.8, 4.6, 'Four of our people are held in this canyon, in a walled yard past the village'], [5.5, 3.2, 'We fight our way up the riverbed and get them out of the cells'], L.sides[1] === 'north' ? [8.8, 7.5, 'Then up the side canyon to the north. The helicopter lands at an oasis. Watch the cliffs for snipers'] : [8.8, 7.5, 'Then on up the canyon to the east. The helicopter lands at an oasis. Watch the cliffs for snipers']],
    voice: (L) => ['rescue-why', 'rescue-what', 'rescue-' + L.sides[1]],
    go: 'Our people are in the yard ahead. Mind your fire near the cells', there: 'cells', careful: ['careful-cells', 'Watch your fire! Our people are in there'], taken: ['freed', 'Cells are open. We have all four'],
    row: 'Prisoners home', home: (s) => some(living(s), s.level.rescue, 'prisoner', 'prisoners'), lost: { prisoners: `All the prisoners were killed by your own fire. ${SAFE}` },
  },
  leader: {
    task: { ...TASK, move1: ['Catch the leader', null], objective: ['Arresting the leader', GUARD], move2: ['Bring the leader out', null], board: ['Squad and leader boarding', KEEP] },
    brief: (L) => [[0.8, 5, 'The militia leader is running. A plane is waiting for them on the airfield'], [6, 4.6, 'We take the leader alive, before that plane leaves'], [10.8, 7.4, `Only the gun on the car and near the plane. Then ${out(L)}`]],
    voice: () => ['air-why', 'air-what'], go: 'The plane is getting ready. Clear the way for us', there: 'air-there', careful: ['air-careful', 'Watch your fire! We want the leader alive'], taken: ['air-taken', 'We have the leader in custody'],
    close: 'Too close to the plane! Only the gun in there', row: 'Leader in custody', home: () => 'The militia leader is in custody and on the way home with the squad.',
    lost: { plane: 'The plane left with the leader aboard. Stop their car on the road to win time, and keep the way clear for the squad.', leader: 'The leader was killed, and we needed them alive. Use only the gun on their car, and stop when it breaks down.', blast: 'The plane went up in flames and the leader is dead. Use only the gun inside the circle round the plane.', prisoners: 'The leader was killed by your own fire, and we needed them alive.' },
  },
  workers: {
    task: { ...TASK, move1: ['Reach the workers', null], objective: ['Freeing the workers', GUARD], move2: ['Bring the workers out', null], board: ['Squad and workers boarding', KEEP] },
    brief: (L) => [[0.8, 4.8, 'Hostages at the oil field. Four workers, locked in the site office'], [5.8, 6.4, 'No rockets or missiles inside the marked circles. One spark and it all goes up'], [12.4, 6, `We get them out, then ${out(L)}`]],
    voice: () => ['oil-why', 'oil-what'], go: 'Only the gun inside the marked circles', there: 'oil-there', careful: ['careful-cells', 'Watch your fire! The workers are in there'], taken: ['oil-taken', 'We have the workers, all four'],
    close: 'Too close to the oil! Only the gun in there', row: 'Workers home', home: (s) => some(living(s), s.level.rescue, 'worker', 'workers'),
    lost: { blast: 'Your fire set off the oil field. Use only the gun inside the marked circles, never rockets, missiles or anything else that explodes.', prisoners: `All the workers were killed by your own fire. ${SAFE}` },
  },
  staff: {
    task: { ...TASK, move1: ['Reach the embassy', null], objective: ['Getting the staff out', GUARD], load: ['Staff boarding the lorries', 'Keep the yard clear'], move2: ['Get the squad away', null] },
    brief: (L) => [[0.8, 4.6, 'The embassy is under attack. Six staff are still inside'], [5.6, 4.8, 'We put them in the lorries in the yard, and the lorries drive out'], [10.6, 6.4, `After that we walk to ${out(L)}`]],
    voice: () => ['emb-why', 'emb-what'], go: 'The staff are inside. Mind your fire near the embassy', there: 'emb-there', careful: ['emb-careful', 'Watch your fire! The staff are in there'], taken: ['emb-load', 'Staff coming out. Keep the yard clear!'],
    gone: ['emb-go', 'The lorries are away. Now us'], row: 'Staff away', home: (s) => { const n = living(s), all = s.level.rescue; return n === all ? 'All six staff got out in the lorries, and the squad is on its way home.' : `${n} of the six staff got out in the lorries.`; }, lost: { prisoners: `All the staff were killed by your own fire. ${SAFE}` },
  },
  crew: {
    task: { ...TASK, move1: ['Reach the crash site', null], objective: ['Freeing the crew', GUARD], move2: ['Bring the crew to the convoy', null], hold: ['Last stand', 'Hold until the convoy arrives'], board: ['Squad and crew boarding', KEEP] },
    brief: (L) => [[0.8, 5, 'One of our helicopters is down in the market. Its crew of three is alive'], [6, 5.4, 'We get them on their feet and walk them to the convoy'], [11.6, 6, `The convoy meets us on ${EXIT.crew[L.sides[1]]}`]],
    voice: () => ['mkt-why', 'mkt-what'], go: 'The crew is in the wreck. Mind your fire near it', there: 'mkt-there', careful: ['mkt-careful', 'Watch your fire! The crew is in that wreck'], taken: ['mkt-taken', 'We have the crew. They can walk'],
    row: 'Crew home', home: (s) => some(living(s), s.level.rescue, 'crew member', 'crew'), lost: { prisoners: `All of the crew were killed by your own fire. ${SAFE}` },
  },
};
export const GOAL_OF = { airfield: 'leader', oilfield: 'workers', embassy: 'staff', market: 'crew' };
export const taleOf = (level) => TALES[level.goal ?? (level.rescue ? 'prisoners' : 'radar')];
export const clock = (secs) => `${Math.floor(Math.ceil(secs) / 60)}:${String(Math.ceil(secs) % 60).padStart(2, '0')}`;
// Every spoken line named here, for the sound files and the tests.
export const SPOKEN = ['air-why', 'air-what', 'air-car', 'air-out', 'air-away', 'air-late', 'air-there', 'air-taken', 'air-careful', 'air-gone', 'oil-why', 'oil-what', 'oil-close', 'oil-there', 'oil-taken', 'oil-blast', 'emb-why', 'emb-what', 'emb-there', 'emb-load', 'emb-go', 'emb-careful', 'mkt-why', 'mkt-what', 'mkt-there', 'mkt-taken', 'mkt-careful'];
export { TALES };
