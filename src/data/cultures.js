// Culture groups (1.2, approved by Rajko 2026-12-07). Five groups placed by geography at world generation, each
// split into 2-3 named cultures (which also pick the syllable set used for names). Group bonuses are kingdom
// modifiers (src/core/modifiers.js); the rules for province culture, assimilation and accepted cultures live in
// src/culture/culture.js. There is no Nomadic group: nomads are a later crisis (roadmap 1.7).
export const CULTURE_GROUPS = {
  imperial: { name: 'Imperial', color: '#b8483c', where: 'Central fertile plains and old cities',
    mods: { tax: 0.1, adminCap: 1, cavAtt: -0.1, trainTime: 0.1 }, buildCost: { palace: -0.15, roads: -0.15 },
    desc: '+10% tax, +1 administrative capacity, Palace and Roads 15% cheaper. -10% cavalry attack, 10% slower recruiting.' },
  highland: { name: 'Highland', color: '#7a6a9a', where: 'Hills and mountains',
    mods: { hillDef: 0.15, iron: 0.1, trade: -0.1, popGrowth: -0.1 }, buildCost: { fortress: -0.15 },
    desc: '+15% defence when defending in hills and mountains, Fortress 15% cheaper, +10% iron. -10% trade, 10% slower growth.' },
  maritime: { name: 'Maritime', color: '#3f7fae', where: 'Coasts and islands',
    mods: { trade: 0.2, fleetCost: -0.15, heavyInf: -0.1 },
    desc: '+20% trade, ships 15% cheaper. -10% attack for heavy infantry (Swordsmen, Pikemen, Men-at-Arms).' },
  northern: { name: 'Northern', color: '#5e8f8a', where: 'The cold north',
    mods: { morale: 6, noWinterAttrition: 1, wood: 0.1, food: -0.1, civilResearch: -0.05 },
    desc: '+10% morale (+6), no winter attrition, +10% wood. -10% food, -5% civil research.' },
  southern: { name: 'Southern', color: '#c99a3a', where: 'Deserts and the hot south',
    mods: { trade: 0.15, noHeatAttrition: 1, heavyInf: -0.1 }, desertFarm: 0.75,
    desc: '+15% trade (caravans), no summer heat attrition, desert farms x0.75 instead of x0.5. -10% attack for heavy infantry; armoured troops tire faster (from 1.5, when battle fatigue arrives).' },
  drevan: { name: 'Drevan', color: '#5f8a4a', where: 'Forested river plains and hills between the heartland and the north',
    mods: { wood: 0.1, lightCavAtt: 0.1, spearAtt: 0.1, devastationRecovery: 0.25, houseLoyalty: 1, tax: -0.1, grudgeGrowth: 0.1 },
    desc: '+10% wood, +10% attack for Light Cavalry and Spearmen, devastated land recovers 25% faster, +1 noble house loyalty. -10% tax, noble feuds grow 10% faster.' },
  // the tribes' own culture: no group bonuses, never placed on the map, not offered at setup
  steppe: { name: 'Steppe', color: '#a88a5a', where: 'The steppe homeland of the tribes', mods: {}, tribal: true,
    desc: 'The culture of the steppe tribes. No group bonuses.' },
};
export const GROUP_IDS = Object.keys(CULTURE_GROUPS).filter((g) => !CULTURE_GROUPS[g].tribal);
/**
 * Named cultures (1.4.2, approved by Rajko 2026-12-07). Every culture has an original invented name; its real-world
 * inspiration is only the hidden flavour of its name pools and ruler titles and is never shown in the game.
 * pool: place syllables (pre + mid + suf), male and female given names, dynasty endings (dyn), realm words.
 * titles: ruler titles by realm size [provinces from, title] (largest first wins).
 */
export const CULTURES = {
  // ---- Imperial
  aurelian: { group: 'imperial', name: 'Aurelian', titles: [[0, 'Dux'], [6, 'Rex'], [14, 'Imperator']], pool: {
    pre: ['Aur', 'Val', 'Cor', 'Lucr', 'Tib', 'Fl', 'Mar', 'Sev', 'Oct', 'Cas', 'Ner', 'Ves', 'Pal', 'Clau'], mid: ['', 'e', 'i', 'an', 'el', 'or', 'ur'], suf: ['ium', 'ia', 'ona', 'entum', 'ica', 'ana', 'orum', 'inum', 'acum'],
    male: ['Aurelan', 'Cassian', 'Decimar', 'Flavian', 'Lucan', 'Marcel', 'Octavan', 'Severin', 'Tiberan', 'Valens', 'Corvin', 'Quintar', 'Aemilan', 'Gaivus'],
    female: ['Aurelia', 'Cassia', 'Flavina', 'Livila', 'Lucilla', 'Marcella', 'Octavina', 'Severa', 'Valeria', 'Corvina', 'Drusila', 'Emilia', 'Julana', 'Tertia'],
    dyn: ['ian', 'ius', 'inus', 'anus', 'ex'], realm: ['Dominion', 'Realm', 'Crown', 'Province'] } },
  vasilean: { group: 'imperial', name: 'Vasilean', titles: [[0, 'Despot'], [6, 'Basileus'], [14, 'Basileus Autokrator']], pool: {
    pre: ['Theo', 'Nik', 'Kal', 'Mes', 'Chry', 'Pal', 'Thes', 'Ser', 'Dor', 'Lyk', 'Eph', 'Kyr', 'Sym', 'Phil'], mid: ['', 'o', 'a', 'e', 'is', 'an', 'el'], suf: ['polis', 'ikon', 'eia', 'ada', 'onia', 'opolis', 'ion', 'ene', 'ara'],
    male: ['Andronikos', 'Basilios', 'Demetrios', 'Isaakios', 'Kallistos', 'Leontios', 'Manouel', 'Nikephoros', 'Theodoros', 'Ioannes', 'Alexios', 'Michael', 'Konstas', 'Stephanos'],
    female: ['Anna', 'Eirene', 'Eudokia', 'Helena', 'Kassia', 'Maria', 'Theodora', 'Zoe', 'Euphrosyne', 'Thekla', 'Agathe', 'Sophia', 'Xenia', 'Melane'],
    dyn: ['enos', 'ates', 'ikos', 'opoulos', 'ides'], realm: ['Despotate', 'Realm', 'Crown', 'Dominion'] } },
  // ---- Highland
  eadmark: { group: 'highland', name: 'Eadmark', titles: [[0, 'Ealdorman'], [6, 'Cyning'], [14, 'High Cyning']], pool: {
    pre: ['Ead', 'Wulf', 'Ash', 'Oak', 'Hun', 'Ald', 'Bran', 'Ceol', 'Ethel', 'Wig', 'Sax', 'Lef', 'Os', 'Ham'], mid: ['', 'ing', 'el', 'er', 'an', 'wy'], suf: ['ham', 'ton', 'wick', 'ford', 'burh', 'stead', 'ley', 'mere', 'dun'],
    male: ['Aelfric', 'Beorn', 'Cuthred', 'Eadwig', 'Godric', 'Leofwine', 'Oswy', 'Wulfstan', 'Aethelbald', 'Ceolric', 'Eadmund', 'Sigebert', 'Hereward', 'Wigmund'],
    female: ['Aelfgifu', 'Eadgyth', 'Godgifu', 'Hild', 'Leofrun', 'Mildreth', 'Wulfrun', 'Aethelflaed', 'Cyneburh', 'Eadburh', 'Osthryth', 'Sigeburh', 'Werburh', 'Ealhswith'],
    dyn: ['ing', 'ingas', 'wold', 'ric'], realm: ['Kingdom', 'Realm', 'Shire', 'March'] } },
  dunvaric: { group: 'highland', name: 'Dunvaric', titles: [[0, 'Toísech'], [6, 'Rí'], [14, 'Ard Rí']], pool: {
    pre: ['Dun', 'Kil', 'Bal', 'Glen', 'Inver', 'Ard', 'Strath', 'Kin', 'Loch', 'Ben', 'Aber', 'Drum', 'Tor', 'Cul'], mid: ['', 'a', 'na', 'ach', 'ar', 'more'], suf: ['more', 'ach', 'dair', 'lin', 'rossa', 'garry', 'veen', 'darra', 'kill'],
    male: ['Aedan', 'Brennach', 'Cormac', 'Domnall', 'Eochaid', 'Fergus', 'Lorcan', 'Niall', 'Ruairc', 'Tadhg', 'Cathal', 'Conall', 'Diarmaid', 'Fiachra'],
    female: ['Aisling', 'Brigid', 'Caoimhe', 'Derbail', 'Eithne', 'Fionnuala', 'Gormlaith', 'Muirenn', 'Niamh', 'Orlaith', 'Sadb', 'Siobhan', 'Une', 'Clodagh'],
    dyn: ['ach', 'agan', 'ain', 'aire'], realm: ['Kingdom', 'Realm', 'Lordship', 'Glens'] } },
  // ---- Maritime
  serenese: { group: 'maritime', name: 'Serenese', titles: [[0, 'Signore'], [6, 'Doge'], [14, 'Doge Serenissimo']], pool: {
    pre: ['Ser', 'Lag', 'Mur', 'Tor', 'Cam', 'Riv', 'Can', 'Pol', 'Bur', 'Lid', 'Chi', 'Mar', 'Vel', 'Gra'], mid: ['', 'a', 'e', 'en', 'ol', 'an'], suf: ['ezza', 'aro', 'ana', 'ina', 'etto', 'ugia', 'ago', 'ona', 'ello'],
    male: ['Andrea', 'Bortolo', 'Domenego', 'Fantin', 'Giacomel', 'Lunardo', 'Marin', 'Nicolò', 'Piero', 'Tomà', 'Zuan', 'Alvise', 'Bernardin', 'Ziliol'],
    female: ['Anzola', 'Bettina', 'Caterina', 'Elena', 'Franceschina', 'Isabetta', 'Lucrezia', 'Marieta', 'Orsola', 'Pellegrina', 'Zanetta', 'Chiara', 'Moresina', 'Lena'],
    dyn: ['ier', 'an', 'ani', 'ardo', 'igo'], realm: ['Most Serene Republic', 'Signory', 'Lagoon', 'Realm'] } },
  skerrish: { group: 'maritime', name: 'Skerrish', titles: [[0, 'Hersir'], [5, 'Jarl'], [12, 'Sea-King']], pool: {
    pre: ['Sker', 'Hval', 'Sund', 'Ey', 'Holm', 'Nes', 'Vag', 'Rost', 'Fær', 'Hav', 'Strau', 'Kalv', 'Brei', 'Ut'], mid: ['', 'a', 'e', 'ar', 'ey'], suf: ['vik', 'ey', 'nes', 'sund', 'holm', 'vag', 'fjord', 'sker', 'hamn'],
    male: ['Asbjorn', 'Brand', 'Eyvind', 'Hakon', 'Hallvard', 'Ketil', 'Olaf', 'Ragnvald', 'Skeggi', 'Thorfinn', 'Ulfkel', 'Vemund', 'Sveinn', 'Ottar'],
    female: ['Aslaug', 'Bergljot', 'Eldrid', 'Gyda', 'Hallgerd', 'Jorunn', 'Ragnhild', 'Sigrun', 'Thorunn', 'Unn', 'Alfhild', 'Gunnhild', 'Ingibjorg', 'Svanhild'],
    dyn: ['ung', 'ling', 'sen', 'ey'], realm: ['Jarldom', 'Isles', 'Sea-Realm', 'Kingdom'] } },
  corsani: { group: 'maritime', name: 'Corsani', titles: [[0, 'Señor'], [6, 'Comte'], [14, 'Rey']], pool: {
    pre: ['Cor', 'Alb', 'Bar', 'Cas', 'Mon', 'Tar', 'Val', 'Ler', 'Gir', 'Ama', 'Port', 'Sal', 'Bel', 'Our'], mid: ['', 'a', 'el', 'en', 'ar', 'o'], suf: ['ona', 'osa', 'eda', 'ella', 'iña', 'era', 'ales', 'ejo', 'ares'],
    male: ['Alvar', 'Berenguer', 'Diego', 'Fernan', 'Guillem', 'Jaume', 'Martí', 'Nuño', 'Pere', 'Ramon', 'Sancho', 'Vidal', 'Gonzalo', 'Ermengol'],
    female: ['Aldonça', 'Blanca', 'Elvira', 'Ermessenda', 'Guiomar', 'Leonor', 'Mafalda', 'Sancha', 'Teresa', 'Urraca', 'Violant', 'Constança', 'Estefania', 'Marquesa'],
    dyn: ['ez', 'és', 'ell', 'ada'], realm: ['County', 'Crown', 'Kingdom', 'Realm'] } },
  // ---- Northern
  hrodmark: { group: 'northern', name: 'Hrodmark', titles: [[0, 'Jarl'], [6, 'Konung'], [14, 'High Konung']], pool: {
    pre: ['Hrod', 'Grim', 'Thor', 'Ulf', 'Sig', 'Hal', 'Bjor', 'Vald', 'Jor', 'Kar', 'Hed', 'Rav', 'Ask', 'Fros'], mid: ['', 'a', 'en', 'ar', 'el'], suf: ['heim', 'mark', 'gard', 'stad', 'by', 'fjell', 'lund', 'vang', 'berg'],
    male: ['Arnulf', 'Bjarni', 'Eirik', 'Gunnar', 'Halfdan', 'Ivar', 'Knut', 'Orm', 'Ragnar', 'Sigurd', 'Sten', 'Torvald', 'Ulf', 'Vali'],
    female: ['Astrid', 'Bodil', 'Freydis', 'Gudrun', 'Helga', 'Ingrid', 'Ragna', 'Sigrid', 'Solveig', 'Thyra', 'Ylva', 'Asa', 'Dagny', 'Runa'],
    dyn: ['ing', 'ung', 'sson', 'ling'], realm: ['Kingdom', 'Realm', 'Mark', 'Hold'] } },
  kalevan: { group: 'northern', name: 'Kalevan', titles: [[0, 'Päämies'], [6, 'Kuningas'], [14, 'Suurkuningas']], pool: {
    pre: ['Kal', 'Väin', 'Tuo', 'Hä', 'Kar', 'Lap', 'Saa', 'Joki', 'Kuu', 'Pohj', 'Ilma', 'Sal', 'Tai', 'Var'], mid: ['', 'a', 'i', 'o', 'ka', 'ne'], suf: ['la', 'järvi', 'koski', 'saari', 'niemi', 'mäki', 'lahti', 'vaara', 'nen'],
    male: ['Ahti', 'Ilmari', 'Joukahainen', 'Kauko', 'Lemmikki', 'Otso', 'Pellervo', 'Tapio', 'Unto', 'Väinö', 'Aslak', 'Kullervo', 'Sampo', 'Tuure'],
    female: ['Aino', 'Annikki', 'Hellevi', 'Ilma', 'Kyllikki', 'Lemmitty', 'Marjatta', 'Sinikka', 'Tellervo', 'Vellamo', 'Aili', 'Kielo', 'Siiri', 'Tuuli'],
    dyn: ['nen', 'la', 'inen', 'lainen'], realm: ['Kingdom', 'Realm', 'Lakes', 'Land'] } },
  // ---- Southern
  zahiri: { group: 'southern', name: 'Zahiri', titles: [[0, 'Sheikh'], [5, 'Emir'], [12, 'Sultan']], pool: {
    pre: ['Zah', 'Qas', 'Ras', 'Dar', 'Mad', 'Bab', 'Sul', 'Jab', 'Wad', 'Har', 'Nur', 'Bad', 'Tal', 'Qal'], mid: ['', 'a', 'i', 'an', 'ar', 'ib'], suf: ['ara', 'iya', 'abad', 'adir', 'ein', 'ira', 'ah', 'un', 'ifa'],
    male: ['Abbas', 'Faris', 'Hamid', 'Idris', 'Jamal', 'Khalid', 'Mansur', 'Nasir', 'Rashid', 'Salim', 'Tariq', 'Yusuf', 'Zaid', 'Harun'],
    female: ['Amina', 'Fatin', 'Halima', 'Jamila', 'Layla', 'Maryam', 'Nur', 'Rabia', 'Safiya', 'Yasmin', 'Zahra', 'Lubna', 'Samira', 'Dunya'],
    dyn: ['id', 'ani', 'iya', 'un'], realm: ['Emirate', 'Sultanate', 'Realm', 'Dominion'] } },
  farsani: { group: 'southern', name: 'Farsani', titles: [[0, 'Marzban'], [6, 'Shah'], [14, 'Shahanshah']], pool: {
    pre: ['Far', 'Pas', 'Kar', 'Nish', 'Ist', 'Bam', 'Ard', 'Shir', 'Zar', 'Mar', 'Kum', 'Rey', 'Gur', 'Tus'], mid: ['', 'a', 'e', 'an', 'ash', 'ar'], suf: ['abad', 'shahr', 'gird', 'ristan', 'abar', 'van', 'kand', 'stan', 'esh'],
    male: ['Ardashir', 'Bahram', 'Dariush', 'Farhad', 'Hormoz', 'Kavad', 'Khusrau', 'Mehran', 'Narseh', 'Peroz', 'Rostam', 'Shapur', 'Vahram', 'Zarir'],
    female: ['Azarmidokht', 'Banu', 'Gordiya', 'Mahin', 'Nahid', 'Parisa', 'Roshan', 'Shirin', 'Tahmina', 'Yasaman', 'Arezu', 'Katayun', 'Mitra', 'Soudabeh'],
    dyn: ['id', 'an', 'ak', 'ian'], realm: ['Shahdom', 'Satrapy', 'Realm', 'Dominion'] } },
  // ---- Drevan (Slavic, 1.4.2)
  rasan: { group: 'drevan', name: 'Rasan', titles: [[0, 'Župan'], [5, 'Knez'], [12, 'Car']], pool: {
    pre: ['Ras', 'Zvec', 'Brod', 'Bel', 'Drag', 'Zlat', 'Vran', 'Dub', 'Kos', 'Slav', 'Mor', 'Tor', 'Bor', 'Prizr'], mid: ['', 'o', 'a', 'e', 'ov', 'an'], suf: ['grad', 'ac', 'ica', 'ovo', 'evo', 'an', 'ište', 'ina', 'nik'],
    male: ['Stefan', 'Uroš', 'Dragutin', 'Vukan', 'Nemanja', 'Radoslav', 'Vladislav', 'Miloš', 'Desimir', 'Branko', 'Dobroslav', 'Strahinja', 'Vojislav', 'Hranislav'],
    female: ['Jelena', 'Milica', 'Anka', 'Dragana', 'Jefimija', 'Ljubica', 'Mara', 'Neda', 'Radmila', 'Stanislava', 'Vukosava', 'Desislava', 'Bojana', 'Zorka'],
    dyn: ['anić', 'ović', 'ić', 'ević'], realm: ['Župa', 'Principality', 'Tsardom', 'Lands'] } },
  volodan: { group: 'drevan', name: 'Volodan', titles: [[0, 'Boyar'], [5, 'Knyaz'], [12, 'Tsar']], pool: {
    pre: ['Volod', 'Nov', 'Bel', 'Yar', 'Pere', 'Smol', 'Tver', 'Rost', 'Mur', 'Gal', 'Pol', 'Lad', 'Ost', 'Vyshe'], mid: ['', 'o', 'a', 'e', 'go', 'ov'], suf: ['grad', 'ozersk', 'slavl', 'gorod', 'sk', 'mir', 'ets', 'ov', 'ino'],
    male: ['Yaroslav', 'Mstislav', 'Vsevolod', 'Izyaslav', 'Rurik', 'Svyatopolk', 'Vladimir', 'Gleb', 'Boris', 'Oleg', 'Igor', 'Rostislav', 'Vyacheslav', 'Dobrynya'],
    female: ['Olga', 'Anastasia', 'Predslava', 'Rogneda', 'Yefrosinya', 'Malusha', 'Ingigerd', 'Zbyslava', 'Evpraksia', 'Vysheslava', 'Dobrodeya', 'Lyubava', 'Zlata', 'Verkhuslava'],
    dyn: ['ovich', 'ich', 'sky', 'in'], realm: ['Principality', 'Grand Principality', 'Tsardom', 'Lands'] } },
  lechan: { group: 'drevan', name: 'Lechan', titles: [[0, 'Vladyka'], [5, 'Kníže'], [10, 'Král']], pool: {
    pre: ['Lech', 'Krak', 'Gniez', 'Pozn', 'Brat', 'Ołom', 'Vysh', 'Pras', 'Brno', 'Plock', 'Kal', 'Sand', 'Wrat', 'Lub'], mid: ['', 'o', 'a', 'e', 'ow', 'ny'], suf: ['ov', 'ice', 'any', 'ín', 'no', 'slav', 'ec', 'owa', 'any'],
    male: ['Bolesław', 'Přemysl', 'Mieszko', 'Spytihněv', 'Bořivoj', 'Władysław', 'Kazimír', 'Václav', 'Ziemomysł', 'Soběslav', 'Jaromír', 'Oldřich', 'Bretislav', 'Leszek'],
    female: ['Dobrava', 'Ludmila', 'Svatava', 'Rycheza', 'Dubravka', 'Kunhuta', 'Bolesława', 'Emma', 'Judita', 'Swiętosława', 'Milada', 'Božena', 'Vratislava', 'Mlada'],
    dyn: ['ovec', 'ski', 'ovic', 'ek'], realm: ['Duchy', 'Kingdom', 'Crown', 'Lands'] } },
  // ---- Steppe tribes (not placed on the map; tribes and the tribal kingdoms they settle into)
  tarkhai: { group: 'steppe', name: 'Tarkhai', titles: [[0, 'Bey'], [3, 'Khan'], [10, 'Khagan']], pool: {
    pre: ['Tark', 'Kara', 'Ak', 'Kok', 'Ulu', 'Bor', 'Tol', 'Kip', 'Sar', 'Alt', 'Tem', 'Ork', 'Bash', 'Qar'], mid: ['', 'a', 'u', 'ai', 'un', 'ar'], suf: ['tai', 'kent', 'tash', 'ordu', 'gan', 'bulak', 'kul', 'tau', 'yurt'],
    male: ['Arslan', 'Batu', 'Bilge', 'Kaidu', 'Kutlug', 'Mengu', 'Nogai', 'Temur', 'Toghrul', 'Tolui', 'Kul Tegin', 'Berke', 'Orda', 'Subutai'],
    female: ['Aigerim', 'Altani', 'Borte', 'Chabi', 'Khutulun', 'Oghul', 'Sorgha', 'Toregene', 'Yesui', 'Ebegei', 'Alaqai', 'Mandukhai', 'Nomolun', 'Qulan'],
    dyn: ['id', 'ai', 'un', 'ar'], realm: ['Khanate', 'Horde', 'Ulus', 'Confederation'] } },
};
export const CULTURE_IDS = Object.keys(CULTURES);
/** Cultures placed on the map at world generation (the steppe culture belongs to the tribes only). */
export const MAP_CULTURE_IDS = CULTURE_IDS.filter((c) => CULTURES[c].group !== 'steppe');
/** Pre-1.2 cultures were name sets, and 1.4.2 renamed most cultures; map old ids to the current culture. */
export const LEGACY_CULTURE = { north: 'hrodmark', west: 'aurelian', east: 'vasilean', south: 'zahiri', steppe: 'farsani',
  aldmeric: 'aurelian', velikan: 'vasilean', cairnish: 'eadmark', gorvan: 'dunvaric', tidewater: 'serenese', nordmark: 'hrodmark', taigan: 'kalevan', solari: 'zahiri', qaradi: 'farsani' };
/** Ruler title for a culture and realm size (provinces). */
export function cultureTitle(c, provinces = 0) { const T = (CULTURES[c] || CULTURES[LEGACY_CULTURE[c]] || CULTURES.aurelian).titles; let t = T[0][1]; for (const [n, x] of T) if (provinces >= n) t = x; return t; }
export const groupOf = (c) => CULTURES[c]?.group || CULTURES[LEGACY_CULTURE[c]]?.group || 'imperial';
export const poolOf = (c) => (CULTURES[c] || CULTURES[LEGACY_CULTURE[c]] || CULTURES.aurelian).pool;
/** Culture rules (approved numbers). */
export const CULTURE_RULES = {
  foreignHappy: -5, foreignTax: -0.1,      // province culture differs from the ruler's and is not accepted
  assimilationPerYear: 0.0025,            // 1.4.2 (approved, was 1%): share of a province's people adopting the ruler's culture each year
  minShare: 0.005,                        // smaller shares fold into the owner's culture
  drevanTempMax: 0.45,                    // Drevan homeland: temperate provinces cooler than this (between the heartland and the north)
  sameGroupMult: 2,                       // twice as fast within the same group
  templeMult: 0.1, townHallMult: 0.1,     // +10% speed per Temple / Town Hall level
  nobleMult: 0.5,                         // +50% when the province has a full noble class (nobles at their cap)
  acceptedBase: 1, acceptedPerPalace: 1 / 3, // accepted cultures: 1 + 1 per 3 Palace levels
  relationsSameGroup: 5, relationsOpposite: -5,
  opposite: { northern: 'southern', southern: 'northern', imperial: 'highland', highland: 'imperial' },
};
