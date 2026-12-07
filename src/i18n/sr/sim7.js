// Serbian (Cyrillic) - fleets, prisoners, battle results, modifiers, calendar, culture, ranks, dynasty, victory, seasons, saves.
export default {
  'Not available.': 'Није доступно.', 'Unknown ship type.': 'Непозната врста брода.', 'Ships are built in your own harbors.': 'Бродови се граде у твојим лукама.', 'Ships are built in coastal provinces.': 'Бродови се граде у приморским покрајинама.',
  'Choose how many.': 'Изабери колико.', 'The fleet is in battle.': 'Флота је у бици.', 'No sea route (only Light ships sail rivers).': 'Нема морског пута (само лаки бродови плове рекама).', 'Not your fleet.': 'Није твоја флота.',
  'Already aboard.': 'Већ на броду.', 'The army and fleet must be in the same port.': 'Војска и флота морају бити у истој луци.', 'The fleet is under way.': 'Флота плови.', 'Lift the siege first.': 'Прво дигни опсаду.',
  'Armies embark in a port you hold.': 'Војске се укрцавају у луци коју држиш.', 'The fleet must be at anchor to land troops.': 'Флота мора бити на сидру да би искрцала војнике.', 'Landing there needs war, alliance or military access.': 'Искрцавање тамо тражи рат, савез или војни пролаз.',
  'That army is not aboard.': 'Та војска није на броду.', 'By law, women of {0} may not command fleets.': 'По закону, жене у {0} не смеју командовати флотама.', '{0} Fleet': 'Флота {0}', '{0} needs Harbor level {1}.': '{0} тражи луку нивоа {1}.',
  '{0} {1}{2} launched at {3} ({4}).': '{0} {1}{2} поринуто у {3} ({4}).', 'Not enough room: {0} soldiers, {1} berths free.': 'Нема довољно места: {0} војника, слободно {1}.',
  'Sea battle off {0} ({1}): {2} won ({3} lost {4} ships, {5} lost {6}).': 'Поморска битка код {0} ({1}): победио је {2} ({3} изгубио {4} бродова, {5} изгубио {6}).', '{0} soldiers drowned.': 'Удавило се {0} војника.', '{0} was caught in a winter storm off {1}.': '{0} је захватила зимска олуја код {1}.',
  // ---- prisoners & combat
  'executed a captured general': 'погубио заробљеног војсковођу', 'Prisoners of war.': 'Ратни заробљеници.', 'released {0} prisoners': 'пустио {0} заробљеника', 'pressed {0} prisoners into service and let {1} go home': 'присилио {0} заробљеника у службу и пустио {1} кући',
  'put {0} prisoners to the sword': 'посекао {0} заробљеника', 'ransomed {0} for {1} gold': 'откупио {0} за {1} злата', 'holds {0} hostage': 'држи {0} као таоца', 'executed the captured general {0}': 'погубио заробљеног војсковођу {0}',
  '{0} {1} after the battle{2}.': '{0} {1} после битке{2}.', '{0} of our men, released by the enemy, have come home to {1}.': '{0} наших људи, које је непријатељ пустио, вратило се кући у {1}.', '{0} was released by {1} with the peace.': '{1} је миром пустио {0}.',
  'Attacking army destroyed': 'Нападачка војска уништена', 'Defending army destroyed': 'Браничка војска уништена', 'Attackers broke and fled': 'Нападачи су се сломили и побегли', 'Defenders broke and fled': 'Браниоци су се сломили и побегли',
  'Both sides wavered; the steadier held the field': 'Обе стране су се колебале; постојанија је одржала бојиште', 'The attack stalled; the defenders held their ground': 'Напад је застао; браниоци су одржали положај', 'The {0} general fell; the army broke': 'Пао је војсковођа ({0}); војска се сломила',
  'Calm': 'Тишина', 'Moderate wind': 'Умерен ветар', 'Strong wind': 'Јак ветар', 'lost its flagship and': 'изгубио адмиралски брод и', 'The enemy fleet was destroyed or fled': 'Непријатељска флота је уништена или побегла', 'Time ran out': 'Време је истекло',
  '{0} from the {1}.': '{0} из {1}.', '{0} {1}breaks off.': '{0} {1}се повлачи.', "{0}'s flagship goes down!": 'Адмиралски брод {0} тоне!', '{0} withdraws.': '{0} се повлачи.',
  'The gate is broken!': 'Капија је проваљена!', 'A breach in the wall!': 'Пробој у зиду!', 'Time ran out: the attack stalled and the defenders held': 'Време је истекло: напад је застао и браниоци су издржали',
  '{0}: the camp is raided and the baggage burned!': '{0}: логор је нападнут и пртљаг спаљен!', '{0}: the general has fallen! The army breaks.': '{0}: војсковођа је пао! Војска се ломи.', '{0}: {1} rally.': '{0}: {1} се прибирају.',
  '{0}: surrounded {1} throw down their arms and surrender.': '{0}: опкољени {1} бацају оружје и предају се.', '{0}: {1} break and run!': '{0}: {1} се ломе и беже!', '{0} withdrew from the field': '{0} се повукао са бојишта',
  "{0}'s general fell and the army broke": 'Војсковођа {0} је пао и војска се сломила', '{0} was routed': '{0} је разбијен', 'Battlefield': 'Бојиште',
  // ---- modifiers
  'faith bonus (Holy Order)': 'предност вере (свети ред)', 'holy sites (Holy Order)': 'света места (свети ред)', 'AI conqueror': 'рачунар освајач', 'AI difficulty bonus': 'предност тежине рачунара', 'tech {0} {1}': 'знање {0} {1}',
  'government {0}': 'уређење {0}', 'special {0}': 'посебно {0}', 'ruler trait {0}': 'особина владара {0}', 'culture group {0}': 'културна скупина {0}', 'faith {0}': 'вера {0}', 'modifier {0}': 'чинилац {0}',
  // ---- calendar (old Serbian month names); dates are '{day} {month} {year}'
  ...Object.fromEntries([['Frostmoon','Сечко'],['Thawmoon','Вељача'],['Seedmoon','Сушац'],['Bloommoon','Лажитрава'],['Greenmoon','Цветањ'],['Sunmoon','Трешњар'],['Highsun','Жетвар'],['Harvestmoon','Гумњар'],['Reapmoon','Гроздобер'],['Leafmoon','Листопад'],['Mistmoon','Студени'],['Darkmoon','Коложег']].map(([e, c]) => [`{0} ${e} {1}`, `{0}. ${c} {1}.`])),
  'Frostmoon': 'Сечко', 'Thawmoon': 'Вељача', 'Seedmoon': 'Сушац', 'Bloommoon': 'Лажитрава', 'Greenmoon': 'Цветањ', 'Sunmoon': 'Трешњар', 'Highsun': 'Жетвар', 'Harvestmoon': 'Гумњар', 'Reapmoon': 'Гроздобер',
  'Leafmoon': 'Листопад', 'Mistmoon': 'Студени', 'Darkmoon': 'Коложег',
  // ---- culture groups
  'Imperial': 'Царска', 'Central fertile plains and old cities': 'Средишње плодне равнице и стари градови', 'Highland': 'Горштачка', 'Hills and mountains': 'Брда и планине', 'Maritime': 'Поморска', 'Coasts and islands': 'Обале и острва',
  'Northern': 'Северна', 'The cold north': 'Хладни север', 'Southern': 'Јужна', 'Deserts and the hot south': 'Пустиње и топли југ', 'Drevan': 'Древанска', 'The steppe homeland of the tribes': 'Степска постојбина племена',
  // ---- culture & ranks
  'Unknown culture.': 'Непозната култура.', 'Already accepted.': 'Већ прихваћено.', 'None of your provinces has this culture.': 'Ниједна твоја покрајина нема ову културу.',
  'All {0} accepted-culture slots are used (1 + 1 per 3 Palace levels).': 'Сва места за прихваћене културе ({0}) су попуњена (1 + 1 на 3 нивоа двора).', 'Most people of {0} now count themselves {1} (were mostly {2}).': 'Већина народа у {0} сада себе сматра: {1} (раније углавном {2}).',
  'No new rank is within reach.': 'Нови ранг није на дохват.', 'The ruler': 'Владар', 'too small to hold its crown': 'премала да задржи круну', 'the new dynasty was never crowned': 'нова династија никад није крунисана',
  'Needs stability {0} (now {1}).': 'Треба стабилност {0} (сада {1}).', 'Needs legitimacy {0} (now {1}).': 'Треба законитост {0} (сада {1}).', '{0} was crowned {1}; {2} is now the {3} of {4}.': '{0} је крунисан за: {1}; {2} је сада {3} {4}.',
  '{0} of the new line was crowned {1} of {2}.': '{0} из нове лозе крунисан је за: {1} {2}.', 'Crowned {0}: +{1} legitimacy.': 'Крунисан за: {0}: +{1} законитости.', '{0} fell to the rank of {1} ({2}); its ruler is now {3}.': '{0} пада на ранг: {1} ({2}); владар је сада {3}.',
  // ---- dynasty
  'Men only: women cannot rule, govern or command.': 'Само мушкарци: жене не могу владати, управљати ни командовати.', ', and may lead armies': ', и могу водити војске',
  'Men first: a woman may rule or govern only when no eligible man exists{0}.': 'Прво мушкарци: жена може владати или управљати само кад нема подобног мушкарца{0}.',
  'the ruler': 'владар', 'your {0}': 'твој {0}', 'head of {0}': 'глава куће {0}', '{0} of the head of {1}': '{0} главе куће {1}', 'kin of {0}': 'род {0}', '{0} now counts {1} a rival ({2}).': '{0} сада сматра {1} супарником ({2}).', '{0} their {1}': '{0} њихов {1}',
  'the old leader': 'стари поглавар', ', under a regency': ', уз регентство', 'passed over for the throne': 'заобиђен за престо', '{0} held its election. {1} replaces {2} at the head of the Commonwealth.': '{0} је одржала изборе. {1} замењује {2} на челу Заједнице.',
  'A child, {0}, was born to {1} of {2}.': 'Дете, {0}, рођено је {1} из {2}.', '{0} came of age and took personal rule of {1}.': '{0} је постао пунолетан и лично преузео власт у {1}.', '{0} of {1} married {2} of {3}.': '{0} из {1} венчао се са {2} из {3}.',
  '{0} of {1} wed {2} of {3}, binding the two houses.': '{0} из {1} венчао се са {2} из {3}, повезавши две куће.', '{0} of {1} died without an heir at home. By right of blood, {2} inherits the realm.': '{0} од {1} умро је без наследника код куће. По праву крви, државу наслеђује {2}.',
  '{0} of {1} died with no heir. {2} of {3} seized the throne.': '{0} од {1} умро је без наследника. {2} из {3} граби престо.', '{0} of {1} died. {2} ({3}) succeeded{4}.': '{0} од {1} је умро. Наследио га је {2} ({3}){4}.',
  'New ruler {0} takes the throne.': 'Нови владар {0} ступа на престо.', 'Succession ({0}).': 'Наслеђе ({0}).',
  // ---- victory, new game, engine
  'Military Supremacy': 'Војна надмоћ', "Hold at least 30% of the world's military power and be the strongest realm.": 'Држи најмање 30% војне моћи света и буди најјача држава.', 'Economic Dominance': 'Привредна превласт',
  "Earn at least 22% of the world's gold income and hold 20,000 gold.": 'Зарађуј најмање 22% златног прихода света и држи 20.000 злата.', 'Diplomatic Hegemony': 'Дипломатска хегемонија', 'Lead a bloc (federation members, allies, vassals) of at least 8 realms.': 'Предводи блок (чланови савеза, савезници, вазали) од најмање 8 држава.',
  'Territorial Empire': 'Царство земље', 'Own at least 33% of all provinces held by any realm.': 'Поседуј најмање 33% свих покрајина које држе државе.', 'Enduring Dynasty': 'Трајна династија',
  'Keep your dynasty on the throne for 60 years and seat its members on 3 other thrones.': 'Задржи династију на престолу 60 година и постави њене чланове на 3 друга престола.', 'Your realm has fallen. You may continue observing the world.': 'Твоја држава је пала. Можеш наставити да посматраш свет.',
  '{0} achieved {1}!': '{0} је постигао: {1}!', 'Victory: {0}! The campaign continues.': 'Победа: {0}! Поход се наставља.', 'the continent': 'континент', 'The age begins. {0} realms vie for {1}.': 'Почиње доба. {0} држава бори се за {1}.',
  '{0} is ruled by {1} of {2} from {3}.': '{0} влада {1} из {2} са седиштем у {3}.', '{0} level {1} completed in {2}.': '{0} ниво {1} завршен у {2}.', 'Research complete: {0} {1}.': 'Истраживање завршено: {0} {1}.',
  // ---- seasons
  'Winter': 'Зима', 'Lean harvests in the north, slow marches through snow and mud, armies in hostile land suffer attrition, storms at sea. In the hot south winter is the growing season.': 'Оскудне жетве на северу, спор марш кроз снег и блато, војске у непријатељској земљи трпе осипање, олује на мору. На топлом југу зима је доба раста.',
  'Spring': 'Пролеће', 'Sowing season. Thaw slows marches in the cold north; spring rains.': 'Доба сетве. Отапање успорава марш на хладном северу; пролећне кише.', 'Summer': 'Лето',
  'Campaigning season. Good harvests in the north; the hot south suffers drought.': 'Доба похода. Добре жетве на северу; топли југ трпи сушу.', 'Autumn': 'Јесен', 'Harvest time: food production peaks. Autumn rains and mud.': 'Време жетве: производња хране на врхунцу. Јесење кише и блато.',
  // ---- saves
  'Save file is not valid JSON.': 'Датотека није исправан JSON.', 'Not an Imperium save file.': 'Није сачувана игра Imperium.', 'Save file is corrupted (checksum mismatch).': 'Датотека је оштећена (контролни збир се не слаже).',
  'Save validation failed:': 'Провера сачуване игре није успела:', 'No migration from save version {0}.': 'Нема надоградње са издања {0}.', 'Save is from a newer version ({0}).': 'Игра је из новијег издања ({0}).',
};
