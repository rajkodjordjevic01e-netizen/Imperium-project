// Serbian (Cyrillic) - construction & research screens, market, crown lands, governments, presets.
export default {
  // ---- build / research
  'Province': 'Покрајина', 'Level': 'Ниво', 'Next level cost': 'Цена следећег нивоа', 'Days': 'Дана', '(+queued)': '(+у реду)', 'Under construction': 'У градњи', 'Nothing is being built.': 'Ништа се не гради.',
  'Idle provinces:': 'Беспослене покрајине:', 'Administration': 'Управа', 'Diplomacy & Intelligence': 'Дипломатија и обавештајство',
  'Civil points come from Universities, military points from the War Academy and Barracks (the capital counts fully, other provinces at half). Each track studies one technology at a time; queued ones start by themselves. From level 4 a technology needs a University or War Academy one level below it.':
    'Грађански бодови долазе од универзитета, војни од ратне академије и касарни (престоница се рачуна у потпуности, остале покрајине упола). Сваки ток проучава једно знање у исто време; она у реду почињу сама. Од нивоа 4 знање тражи универзитет или ратну академију један ниво нижу.',
  'Civil': 'Грађанско', 'Half of the resources are refunded.': 'Половина добара се враћа.', 'Idle: choose a technology below.': 'Беспослено: изабери знање испод.', 'Queue:': 'Ред:', 'Click to remove': 'Кликни за уклањање',
  'Queued': 'У реду', 'Queue': 'Стави у ред', 'Total now:': 'Укупно сада:',
  'Each province builds one project at a time (queue of up to {0}). Resources are paid when you queue an order. Cancelling refunds 100% of waiting orders and 60% of the one under way.': 'Свака покрајина гради један подухват у исто време (ред до {0}). Добра се плаћају при наручивању. Отказивање враћа 100% наруџбина на чекању и 60% оне у току.',
  '{0} {1} queued in {2}.': '{0} {1} у реду у {2}.', '{0} research · {1} points a day': '{0} истраживање · {1} бодова дневно', '{0} / {1} · {2} days ({3})': '{0} / {1} · {2} дана ({3})', '{0} · level {1} / {2}': '{0} · ниво {1} / {2}',
  '{0} points · about {1} days': '{0} бодова · око {1} дана', 'Research started: {0} {1}.': 'Истраживање почело: {0} {1}.', 'Research {0}': 'Истражи {0}', 'Available ({0})': 'Доступно ({0})', 'Locked ({0})': 'Закључано ({0})',
  'Complete ({0})': 'Завршено ({0})', 'Total now: {0}.': 'Укупно сада: {0}.', '{0} capped at {1}% overall': '{0} ограничено на {1}% укупно', 'Next level: {0}.{1}{2}': 'Следећи ниво: {0}.{1}{2}',
  // ---- market
  'Trade Market': 'Трг', 'Your trading house': 'Твоја трговачка кућа', 'Market fee': 'Тржишна такса', 'Transport this month': 'Превоз овог месеца', 'Storage': 'Складиште', 'How the market works': 'Како трг ради',
  'All realms trade on one shared market with limited stock. Buying drains stock and raises the price; selling floods it and lowers the price. Stocks drift back toward equilibrium each month. Fees fall with Markets and the Trade technology; Markets and Transportation raise how much you can move per month. Caravans may be raided while you are at war.':
    'Све државе тргују на једном заједничком тргу са ограниченим залихама. Куповина црпи залихе и диже цену; продаја их преплављује и обара цену. Залихе се сваког месеца враћају ка равнотежи. Таксе падају са пијацама и знањем Трговине; пијаце и Превоз повећавају колико можеш превести месечно. Каравани могу бити опљачкани док ратујеш.',
  'Good': 'Роба', 'Price': 'Цена', 'Stock': 'Залиха', 'You have': 'Имаш', 'Quantity': 'Количина', 'Buy': 'Купи', 'Sell': 'Продај', 'Price history': 'Кретање цена', 'Goods': 'Роба',
  'Equilibrium stock {0}': 'Равнотежна залиха {0}', 'Cost about {0} gold including fee': 'Кошта око {0} злата са таксом', 'Buy ({0}g)': 'Купи ({0}з)', 'Earn about {0} gold after fee': 'Доноси око {0} злата после таксе', 'Sell ({0}g)': 'Продај ({0}з)',
  "Prices can move between {0}× and {1}× of each good's base price. Quotes update as you change the quantity (re-open to refresh).": 'Цене се крећу између {0}× и {1}× основне цене сваке робе. Понуде се мењају са количином (поново отвори за освежење).',
  // ---- crown lands
  'Royal Demesne': 'Краљевски домен', 'Crown Domain': 'Крунски посед', 'Imperial Provinces': 'Царске покрајине', 'Signoria Holdings': 'Поседи синьорије', 'Temple Lands': 'Храмовне земље',
  'Commonwealth Lands': 'Земље Заједнице', "Khan's Pastures": 'Канови пашњаци',
  // ---- politics data
  'Very Low': 'Врло низак', 'Low': 'Низак', 'Moderate': 'Умерен', 'High': 'Висок', 'Very High': 'Врло висок', 'Extortionate': 'Зеленашки',
  'Feudal Monarchy': 'Феудална монархија', 'Vassal lords raise levies cheaply and govern distant lands, but keep part of the taxes.': 'Вазална господа јефтино скупљају војску и управљају далеким земљама, али задржавају део пореза.',
  'Absolute Monarchy': 'Апсолутна монархија', 'Power rests with the crown: higher taxes and efficient projects, nobles resent it.': 'Моћ почива на круни: виши порези и делотворни подухвати, властела негодује.',
  'Imperial Administration': 'Царска управа', 'A professional civil service governs a large empire efficiently.': 'Стручно чиновништво делотворно управља великим царством.',
  'Merchant Republic': 'Трговачка република', 'Guild councils elect a doge. Rich trade, expensive armies, no succession crises.': 'Еснафска већа бирају дужда. Богата трговина, скупе војске, без криза наслеђа.',
  'Theocracy': 'Теократија', 'The clergy rules. Very stable and devout, slower civil research.': 'Влада свештенство. Врло стабилна и побожна, спорије грађанско истраживање.',
  'Tribal Confederation': 'Племенски савез', 'Clans unite behind a warlord. Fierce cavalry, weak administration.': 'Кланови се уједињују иза војсковође. Жестока коњица, слаба управа.',
  'Commonwealth': 'Заједница', 'A Renaissance commonwealth of citizens and estates. Elected leaders every ten years, strong economy and research, but professional soldiers cost more and the nobility resents lost privileges.':
    'Ренесансна заједница грађана и сталежа. Бирани поглавари сваких десет година, јака привреда и истраживање, али плаћени војници коштају више, а властела жали за изгубљеним повластицама.',
  'Radiant Faith': 'Сјајна вера', 'Old Covenant': 'Стари завет', 'Way of the Ancestors': 'Пут предака',
  'Vineyards': 'Виногради', 'Silk': 'Свила', 'Spices': 'Зачини', 'Gold Vein': 'Златна жица', 'Horse Breeders': 'Ергеле', 'Yew Groves': 'Тисови гајеви', 'Coal Seams': 'Слојеви угља', 'Marble': 'Мермер',
  'Salt Pans': 'Солане', 'Incense': 'Тамјан', 'Great Timber': 'Велика грађа', 'Healing Herbs': 'Лековито биље',
  'The Conqueror': 'Освајач', 'Seeks glory through conquest; invests in armies and attacks the weak.': 'Тражи славу у освајању; улаже у војске и напада слабе.',
  'The Merchant': 'Трговац', 'Builds wealth, markets and trade networks; avoids costly wars.': 'Гради богатство, пијаце и трговачке мреже; избегава скупе ратове.',
  'The Diplomat': 'Дипломата', 'Builds alliances, federations and vassal networks.': 'Гради савезе, лиге и мреже вазала.', 'The Defender': 'Бранилац', 'Fortifies borders and garrisons; joins defensive pacts.': 'Утврђује границе и посаде; приступа одбрамбеним споразумима.',
  'The Manipulator': 'Сплеткарош', 'Spies, sabotages and strikes at distracted rivals.': 'Уходи, саботира и удара на заузете супарнике.', 'The Expansionist': 'Ширитељ', 'Colonises, annexes and consolidates land and resources.': 'Насељава, припаја и учвршћује земљу и добра.',
  'Easy': 'Лако', 'AI re-plans rarely, misjudges threats and builds inefficiently.': 'Рачунар ретко планира, погрешно процењује претње и гради неделотворно.', 'Competent AI.': 'Вешт рачунар.', 'Hard': 'Тешко',
  'Sharp AI that coordinates armies and allies.': 'Оштар рачунар који усклађује војске и савезнике.', 'Very Hard': 'Врло тешко', 'Near-optimal AI decisions. Still no cheating.': 'Готово најбоље одлуке. И даље без варања.',
  'One continent, balanced resources.': 'Један континент, уравнотежена добра.', 'Resource-Rich': 'Богат добрима', 'More fertile land and special resources. Faster economies.': 'Више плодне земље и посебних добара. Бржа привреда.',
  'Militarized': 'Ратнички', 'Large starting armies, more barbarians, aggressive rulers.': 'Велике почетне војске, више варвара, ратоборни владари.', 'Fragmented': 'Раздробљен',
  'Several landmasses and mountain ranges split the world.': 'Неколико копна и планинских венаца дели свет.', 'Parameters are rolled from the seed.': 'Поставке се извлаче из семена.',
};
