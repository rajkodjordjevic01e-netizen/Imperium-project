// Scaffolded from 1.4.7 saves by genstate.mjs, then maintained by hand. Field names mirror the 1.4.7 save format
// so the importer and the parity diff map one to one.
#nullable disable
using System.Text.Json;
using System.Text.Json.Serialization;
using Imperium.Core;
namespace Imperium.Sim;

public sealed partial class World
{
    public double version;
    public string calendar;
    public List<Claim> claims;
    public OMap<List<double>> incidents;
    public double genVersion;
    public string seed;
    public Settings settings;
    public Preset preset;
    public int day;
    public int nextId;
    public uint rngState;
    public WorldMap map;
    public List<Province> provinces;
    public List<Kingdom> kingdoms;
    public IdMap<Character> chars;
    public IdMap<Army> armies;
    public IdMap<Fleet> fleets;
    public List<War> wars;
    public List<Treaty> treaties;
    public List<Federation> federations;
    public List<Coalition> coalitions;
    public OMap<Relation> relations;
    public MarketState market;
    public List<HistoryEntry> history;
    public List<Note> notes;
    public List<BattleReport> reports;
    public IdMap<IdMap<OMap<IntelRec>>> intel;
    public List<object> spyMissions;
    public List<ColonyMission> colonyMissions;
    public WorldStats stats;
    public EventsState events;
    public Victory victory;
    public int? playerId;
    public List<PendingItem> pending;
    public List<HolySites> holySites;
    public OMap<League> leagues;
    public OMap<CustomFaith> customFaiths;
    public OMap<House> houses;
    public List<Tribe> tribes;
    public double campTarget;
    public bool manualBattles;
    public PendingBattle pendingBattle;
    public PendingNaval pendingNaval;
    public double barbarianDefeats;
    public double nobleRevolts;
    public ReportsPrisoners pendingPrisoners;
    public FogSeen fogSeen;
    public CoinBook coin;
    public Fcache _fcache;
    public Power _power;
    public NumMap _aiCal;
    public NumMap _aiHz;
    public OMap<double> gpSuspect;
    public List<int> greatPowers;
    public List<PrivateWar> privateWars;
    public AiConquests aiConquests;
    public NumMap _aiConqRate;
    public NumMap _aiExCal;
    public List<int> deathQueue;
    public List<PrisonerReturns> prisonerReturns;
    public List<NumMap> allianceBans;
    public List<NumMap> hostages;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Claim
{
    public int id;
    public int holder;
    public int target;
    public string type;
    public List<int> provinces;
    public string why;
    public double day;
    public double until;
    public bool fabricated;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Settings
{
    public double continents;
    public bool? fog;
    public string seed;
    public string size;
    public double numAI;
    public string difficulty;
    public double aggression;
    public string startingResources;
    public string startingConditions;
    public string preset;
    public double speed;
    public SettingsVictory victory;
    public SettingsIntervals intervals;
    public double aiBonus;
    public object playerName;
    public bool observer;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class SettingsVictory
{
    public bool military;
    public bool economic;
    public bool diplomatic;
    public bool territorial;
    public bool dynastic;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class SettingsIntervals
{
    public object aiEval;
    public double diplomacy;
    public double market;
    public double events;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Preset
{
    public string name;
    public double landRatio;
    public double continents;
    public double resourceMult;
    public double specialChance;
    public double startArmyMult;
    public double barbarianDensity;
    public double independentShare;
    public double mountainBias;
    public string desc;
    public string id;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class WorldMap
{
    public double w;
    public double h;
    public List<double> terr;
    public List<double> river;
    public List<List<List<double>>> rivers;
    public List<double> owner;
    public List<double> height;
    public double seaLevel;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Province
{
    public int id;
    public double cells;
    public double cx;
    public double cy;
    public string terrain;
    public double temp;
    public string climate;
    public bool river;
    public bool coastal;
    public bool lakeside;
    public NumMap mix;
    public List<Neighbor> neighbors;
    public double landmass;
    public bool island;
    public bool pass;
    public string name;
    public string culture;
    public NumMap cultures;
    public int? owner;
    public int? controller;
    public string type;
    public double pop;
    public NumMap buildings;
    public List<ProvincesQueue> queue;
    public double happiness;
    public double unrest;
    public double? taxOverride;
    public string guild;
    public double extraShelter;
    public List<ProvinceModifier> modifiers;
    public int? governor;
    public NumMap garrison;
    public double wallHp;
    public string religion;
    public string special;
    public double devastation;
    public double lastPillage;
    public double conqueredDay;
    public bool colony;
    public Camp camp;
    public NumMap city;
    public double? occupiedSince;
    public List<ProvincesRecruitQueue> recruitQueue;
    public ProvincesSiege siege;
    public ProvinceStats stats;
    public List<int> coreOf;
    public List<ProvincesSeaNb> seaNb;
    public string seaWater;
    public List<double> anchor;
    public bool direct;
    public string baron;
    public double nobles = double.NaN; // JS: missing on provinces never owned (strata.js initialises on first use)
    public NumMap work;
    public bool workAuto;
    public NumMap workers;
    public double? silver;
    public string focus;
    public string holySite;
    public double clergy;
    public string convTo;
    public double conv;
    public double purse;
    public double happyTarget;
    public double? invest;
    public bool focusSetByAi;
    public double? levy;
    public double assim;
    public double? plague;
    public double? annexedDay;
    public NumMap rebelHeld;
    public NumMap lostBy;
    public double famine;
    public List<ProvincesShipQueue> shipQueue;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Neighbor
{
    public int id;
    public double len;
    public bool river;
    public double dist;
    public double cost;
    public bool sea;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ProvincesQueue
{
    public string b;
    public double level;
    public double days;
    public double left;
    public NumMap cost;
    public double baron;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Camp
{
    public string kind;
    public string name;
    public double level;
    public object army;
    public double threat;
    public double raidCooldown;
    public NumMap loot;
    public NumMap units;
    public int? tribe;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ProvincesRecruitQueue
{
    public string type;
    public double count;
    public double left;
    public double days;
    public string dest;
    public NumMap cost;
    public double pop;
    public IdMap<double> from;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ProvincesSiege
{
    public int by;
    public List<int> armies;
    public double start;
    public double supplies;
    public double wallMax;
    public double towers;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ProvinceStats
{
    public double labor;
    public double jobs;
    public double employed;
    public double unemployed;
    public NumMap workers;
    public NumMap @out;
    public double value;
    public double valueBase;
    public double silver;
    public double merchant;
    public NumMap prod;
    public double tax;
    public NumMap consumption;
    public double crownShare;
    public double baronGold;
    public double housing;
    public double shelter;
    public bool riot;
    public bool rebellion;
    public NumMap gov;
    public double happyEff;
    public double taxLevel;
    public double ox;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ProvincesSeaNb
{
    public int id;
    public double dist;
    public string water;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ProvincesShipQueue
{
    public string type;
    public double count;
    public double left;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Kingdom
{
    public int id;
    public string name;
    public string @short;
    public bool nameFixed;
    public bool isPlayer;
    public bool alive;
    public bool tribal;
    public int capital;
    public string culture;
    public string religion;
    public string government;
    public List<string> acceptedCultures;
    public double piety;
    public bool tolerant;
    public double excommunicated;
    public string personality;
    public string tradition;
    public string color;
    public NumMap res;
    public NumMap rp;
    public NumMap use;
    public double? foodRatio;
    public double matIndex;
    public NumMap techs;
    public KingdomsResearch research;
    public List<string> researchQueue;
    public double taxLevel;
    public List<int> provinces;
    public double stability;
    public double legitimacy;
    public double warExhaustion;
    public double prestige;
    public double? honor;
    public double threat;
    public double spies;
    public List<SpyMission> spyMissions;
    public int? overlord;
    public double liberty;
    public int rulerId;
    public string dynasty;
    public int? regent;
    public List<KingdomsModifiers> modifiers;
    public NumMap mods;
    public List<KingdomsActivity> activity;
    public KingdomsAiMemory aiMemory;
    public KingdomStats stats;
    public double founded;
    public IdMap<bool> knownKingdoms;
    public NumMap marketTrades;
    public double wars;
    public double battlesWon;
    public double battlesLost;
    public int? rebelOf;
    public bool autoManage;
    public double armyCounter;
    public double foodShortageDays;
    public object lastStats;
    public Flag flag;
    public double startScore;
    public double courtSpend;
    public bool modsDirty;
    public double storage;
    public double arsenalCut;
    public double? rank;
    public string rankDynasty;
    public double? crownDue;
    public double? rankLowSince;
    public NumMap cx;
    public double? coin;
    public double? coinFactor;
    public double? coinBase;
    public double? priceLevel;
    public OMap<bool> lack;
    public NumMap ledger;
    public double upkeepDue;
    public double maintDue;
    public double ironDue;
    public bool foodPriority;
    public NumMap resEnd;
    public NumMap lastNet;
    public double debtDays;
    public double stabilityTarget;
    public Mind mind;
    public string succession;
    public double? lawChanged;
    public double spentHome;
    public double lastUpkeepPaid;
    public double lastIronUpkeep;
    public double lastSpoiled;
    public double lastWares;
    public double lastImports;
    public double lastFoodBought;
    public KingdomsLastTrade lastTrade;
    public IdMap<double> farmPlan;
    public double? lastWarDay;
    public double? rivalGraceUntil;
    public double gpChecks;
    public IdMap<double> spyNet;
    public int? spymaster;
    public NumMap holyOrder;
    public double holyKnightUpkeep;
    public string dynastyName;
    public double dynastySince;
    public double lastTradeIncome;
    public double tradeIncome;
    public NumMap lastYear;
    public NumMap ledgerYear;
    public int? rival;
    public double? rivalSince;
    public bool rivalWarned;
    public bool rivalPenaltyWarned;
    public List<double> envoyJobs;
    public IdMap<double> spyAssign;
    public bool fairStart;
    public double horseTrade;
    public double lastPeace;
    public double lastSuccession;
    public double? lastElectionShare;
    public bool kingsPeace;
    public bool _holyWar;
    public double? lastCoronation;
    public bool capitalLost;
    public double fallen;
    public List<KingdomsThreatLog> threatLog;
    public List<KingdomsHonorLog> honorLog;
    public NumMap lastLoot;
    public double gpGrace;
    public double? lastTreatyBreak;
    [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] public double? govChanged; // JS: undefined for starting realms (never reformed), so "day - govChanged" is NaN
    public NumMap falseIntel;
    public List<List<object>> libertyParts;
    public double fleetCounter;
    public double rivalLessMonths;
    public Founding founding;
    public double deterUntil;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsResearch
{
    public ResearchSlot civil;
    public ResearchSlot military;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ResearchSlot
{
    public string id;
    public double level;
    public double progress;
    public double need;
    public NumMap cost;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class SpyMission
{
    public int id;
    public int owner;
    public int target;
    public string type;
    public double spies;
    public double done;
    public double chance;
    public string dir;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsModifiers
{
    public string id;
    public string name;
    public NumMap mods;
    public double? until;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsActivity
{
    public double day;
    public string text;
    public string reason;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsAiMemory
{
    public List<object> goals;
    public double lastEval;
    public double wantsPeace;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomStats
{
    public double pop;
    public double value;
    public double valueBase;
    public NumMap prod;
    public double tax;
    public double foodUse;
    public NumMap armyUpkeep;
    public double maintenance;
    public double employed;
    public double unemployed;
    public double labor;
    public double happiness;
    public double soldiers;
    public double garrison;
    public double provinces;
    public double garrisonGold;
    public double fieldGold;
    public double fleetUpkeep;
    public double overextension;
    public double treasuryCap;
    public double treasuryLoss;
    public double silver;
    public double foodSpoiled;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Flag
{
    public List<string> colors;
    public string div;
    public string sym;
    public string symColor;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsLack
{
    public bool wood;
    public bool stone;
    public bool iron;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Mind
{
    public double v;
    public NumMap pers;
    public int? rulerId;
    public NumMap knobs;
    public bool duel;
    public Plan plan;
    public List<KingdomsMindCandidates> candidates;
    public IdMap<double> prospects;
    public MindMemory memory;
    public List<KingdomsMindLog> log;
    public KingdomsMindStats stats;
    public double nextExchequer;
    public double nextStrategy;
    public bool atWar;
    public string sig;
    public string shock;
    public double rho;
    public double armyTarget;
    public double warChest;
    public double revoltLimit;
    public double minOdds;
    public KingdomsMindHome home;
    public bool guardBreached;
    public List<int> hot;
    [JsonIgnore] public Dictionary<double, HomeFrontRes> _hfc;
    public double armyWorth;
    public double goldPrice;
    public double horizon;
    [JsonIgnore] public Dictionary<int, WhatIfRes> _base;
    [JsonIgnore] public HomeFrontRes _hf;
    public double? exLast;
    public NumMap taxStress;
    public double soldierMonth;
    public double soldierWorth;
    public double armyGap;
    public bool armyAtCap;
    public NumMap ptValue;
    public double danger;
    public double rhoGold;
    public double lastSpend;
    public NumMap work;
    public double? foodTarget;
    public double lastReview;
    public double exWar;
    public double? exRate;
    public double? exPeak;
    public bool overseas;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Plan
{
    public string type;
    public int? target;
    public double worth;
    public string why;
    public double since;
    public double? power;
    public string cb;
    public bool holy;
    public double? odds;
    public double? ex;
    public double? ema;
    public double bad;
    public bool forge;
    public double? noClaim;
    public int? war;
    public List<int> aim;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsMindCandidates
{
    public string label;
    public double worth;
    public string why;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class MindMemory
{
    public IdMap<double> lost;
    public IdMap<KingdomsMindMemoryBonds> bonds;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsMindMemoryBonds
{
    public double? good;
    public double? bad;
    public double? swornSince;
    public double? sworn;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsMindLog
{
    public double d;
    public string m;
    public string t;
    public string w;
    public string g;
    public double s;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsMindStats
{
    public double warsDeclared;
    public double aimsMet;
    public double aimsFailed;
    public double plansDropped;
    public double guardHeld;
    public double guardBreachDeclared;
    public double warbandsHired;
    public double warbandGold;
    public IdMap<List<double>> calib;
    public List<double> exCal;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsMindHome
{
    public double worst;
    public int? pid;
    public double stability;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsLastTrade
{
    public NumMap sold;
    public NumMap bought;
    public double duty;
    public double paid;
    public double fee;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsThreatLog
{
    public double day;
    public double v;
    public string why;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class KingdomsHonorLog
{
    public double day;
    public double v;
    public string why;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Character
{
    public int id;
    public string name;
    public string dynasty;
    // kingdomId, house and alive are properties so the living-character index (Chars.charIndex) hears about changes.
    int? _kingdomId; public int? kingdomId { get => _kingdomId; set { if (_kingdomId != value) { _kingdomId = value; _ix?.Touch(this); } } }
    public string gender;
    public double born;
    public double? died;
    bool _alive; public bool alive { get => _alive; set { if (_alive != value) { _alive = value; _ix?.Touch(this); } } }
    public int? father;
    public int? mother;
    public int? spouse;
    public List<int> children;
    public List<string> traits;
    public NumMap skills;
    public double loyalty;
    public NumMap xp;
    public double health;
    public bool noble;
    public string culture;
    public Post post;
    public string deathCause;
    string _house; public string house { get => _house; set { if (!string.Equals(_house, value)) { _house = value; _ix?.Touch(this); } } }
    public string spec;
    public double exiled;
    public NumMap captive;
    public int? rival;
    public string rivalWhy;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
    [JsonIgnore] internal CharIndex _ix; [JsonIgnore] internal int? _ixK; [JsonIgnore] internal string _ixH; [JsonIgnore] internal bool _ixPending;
}

public sealed partial class Post
{
    public string type;
    public int? pid;
    public int? army;
    public int? fleet;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Army
{
    public int id;
    int _owner; public int owner { get => _owner; set { if (_owner != value) { _owner = value; Imperium.Sim.Armies.OwnerVersion++; } } } // owner changes invalidate Armies.byOwner
    public string name;
    public NumMap units;
    public int loc;
    public List<int> path;
    public double progress;
    public int? general;
    public double morale;
    public string formation;
    public string stance;
    public ArmiesTask task;
    public double supply;
    public bool inBattle;
    public int home;
    public double created;
    public double? crossedRiver;
    public NumMap turncoats;
    public double occupyDays;
    public int? siegeOf;
    public bool bloodied;
    public int? fed;
    public bool raid;
    public int? warband;
    public double warbandUntil;
    public ArmyTransport transport;
    public int? embarked;
    public double landedDay;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ArmiesTask
{
    public string type;
    public int target;
    public int? war;
    public int? army;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Fleet
{
    public int id;
    public int owner;
    public string name;
    public NumMap ships;
    public NumMap dmg;
    public int loc;
    public List<int> path;
    public double progress;
    public int? admiral;
    public double morale;
    public List<int> cargo;
    public bool flagshipAfloat;
    public int home;
    public double created;
    public FleetTask task;
    public double? lastBattle;
    public bool battleLock;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}
public sealed class FleetTask { public string type; public int? target; public int? army; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

public sealed partial class War
{
    public int id;
    public string name;
    public List<int> att;
    public List<int> def;
    public int attLeader;
    public int defLeader;
    public string goal;
    public double start;
    public bool active;
    public double score;
    public List<int> battles;
    public NumMap points;
    public NumMap casualties;
    public int? coalition;
    public List<int> targetProvinces;
    public WarsCb cb;
    public IdMap<string> aiGoal;
    public IdMap<WarsAiAim> aiAim;
    public WarsResult result;
    public double? end;
    public IdMap<bool> _aimDone;
    public int? fed;
    public int? sphere;
    public bool holy;
    public string faith;
    public string targetFaith;
    public int? founding;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class WarsCb
{
    public string type;
    public List<int> provinces;
    public string why;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class WarsAiAim
{
    public List<int> provinces;
    public double value;
    public double odds;
    public double months;
    public double ex;
    public double ex0;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class WarsResult
{
    public string winner;
    public PeaceTerms terms;
    public string desc;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}



public sealed partial class Treaty
{
    public int id;
    public string type;
    public int a;
    public int b;
    public double start;
    public double? until;
    public TreatiesData data;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class TreatiesData
{
    public List<double> chars;
    public double rate;
    public double since;
    public double paid;
    public string vtype;
    public bool aiTyped;
    public double? loyalSince;
    public double? ward;
    public double gifts;
    public double rateAdj;
    public double tribSet;
    public double missed;
    public double years;
    public double? gold;
    public double? annexStart;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Federation
{
    public int id;
    public string name;
    public int leader;
    public List<int> members;
    public double founded;
    public double? cohesion;
    public Vault vault;
    public IdMap<double> contrib;
    public IdMap<double> arrears;
    public IdMap<double> withdrawn;
    public IdMap<double> lastAsk;
    public List<FedLoan> loans;
    public List<FedVote> votes;
    public int? armyId;
    public FedTerm elected;
    public FedTerm disgraced;
    public IdMap<double> lastEmbezzle;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Vault
{
    public double level;
    public double gold;
    public IdMap<double> deposits;
    public IdMap<double> voluntary;
    public double? looted;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class FedVote
{
    public double day;
    public string what;
    public double share;
    public bool passed;
    public IdMap<bool> by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Coalition
{
    public int id;
    public int target;
    public List<int> members;
    public double formed;
    public int leader;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Relation
{
    public double trust;
    public double hostility;
    public double fear;
    public double respect;
    public double alignment;
    public List<RelationsMem> mem;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class RelationsMem
{
    public string t;
    public double v;
    public double d;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class MarketState
{
    public OMap<MarketGood> goods;
    public double volume;
    public bool eco2;
    public double worldPop;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class HistoryEntry
{
    public double day;
    public string type;
    public string text;
    public List<int> k;
    public double imp;
    public NumMap x;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Note
{
    public int id;
    public double day;
    public string text;
    public string kind;
    public string type;
    public NumMap data;
    public bool read;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class BattleReport
{
    public int id;
    public double day;
    public string kind;
    public int pid;
    public string place;
    public string winner;
    public string reason;
    public double rounds;
    public string terrain;
    public bool assault;
    public NumMap fort;
    public SideReport attacker;
    public SideReport defender;
    public NumMap recovered;
    public string generalSlain;
    public int attK;
    public int? defK;
    public string attName;
    public string defName;
    public List<NumMap> roundLog;
    public ReportsPrisoners prisoners;
    public int? generalCaptured;
    [JsonIgnore] public int? reportId;
    public string water;
    public string gauge;
    public List<NumMap> log;
    public bool manual;
    public object wind;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class SideReport
{
    public NumMap start;
    public NumMap losses;
    public NumMap survivors;
    public double morale;
    public double strength;
    public int owner;
    public NumMap lost;
    public bool flagshipSunk;
    public double drowned;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ReportsPrisoners
{
    public NumMap units;
    public double total;
    public int from;
    public int by;
    public int? army;
    public string place;
    public double day;
    public int? general;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Intel
{
    public IntelScoutMilitary scout_military;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class IntelScoutMilitary
{
    public double day;
    public IntelScoutMilitaryData data;
    public double accuracy;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class IntelScoutMilitaryData
{
    public double soldiers;
    public NumMap units;
    public List<NumMap> forts;
    public double armies;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class WorldStats
{
    public List<StatsYearly> yearly;
    public NumMap counts;
    public double aiReviews;
    public double aiDeferred;
    public OMap<AiUseRec> aiUse;
    public NumMap honorWhy;
    public IdMap<double> milPts;
    public NumMap fed;
    public StatsPeace peace;
    public double navalBattles;
    public double seaInvasions;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsYearly
{
    public double year;
    public double alive;
    public double pop;
    public double gold;
    public double soldiers;
    public double activeWars;
    public double totalWars;
    public double treaties;
    public double alliances;
    public double federations;
    public double coalitions;
    public double vassals;
    public List<StatsYearlyTop> top;
    public double maxProv;
    public double rebellions;
    public double battles;
    public StatsYearlyPlayer player;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsYearlyTop
{
    public string name;
    public double prov;
    public double score;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsYearlyPlayer
{
    public double prov;
    public bool alive;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUse
{
    public StatsAiUseTitleGranted title_granted;
    public StatsAiUseSuccessionLaw succession_law;
    public StatsAiUseProposal proposal;
    public StatsAiUseTribeMarry tribe_marry;
    public StatsAiUseRivalNamed rival_named;
    public StatsAiUseRecruit recruit;
    public StatsAiUseHouseDemandAnswered house_demand_answered;
    public StatsAiUseMarketBuy market_buy;
    public StatsAiUseTribeGift tribe_gift;
    public StatsAiUseFestival festival;
    public StatsAiUseHouseGift house_gift;
    public StatsAiUseScout scout;
    public StatsAiUseAgentsAssigned agents_assigned;
    public StatsAiUseHouseMarriage house_marriage;
    public StatsAiUseSabotage sabotage;
    public StatsAiUseStealTech steal_tech;
    public StatsAiUseTribeHorse tribe_horse;
    public StatsAiUseFabricateClaim fabricate_claim;
    public StatsAiUseWarDeclared war_declared;
    public StatsAiUseWarDeclaredWithCb war_declared_with_cb;
    public StatsAiUseWarPlanCancelled war_plan_cancelled;
    public StatsAiUsePeaceMade peace_made;
    public StatsAiUseCultureAccepted culture_accepted;
    public StatsAiUseMissionaries missionaries;
    public StatsAiUseRankCoronation rank_coronation;
    public StatsAiUseGarrisonHot garrison_hot;
    public StatsAiUseTolerance tolerance;
    public StatsAiUseFederationWar federation_war;
    public StatsAiUseArmyMerge army_merge;
    public StatsAiUseFeudMarriage feud_marriage;
    public StatsAiUseKingsPeace kings_peace;
    public StatsAiUseAllianceBroken alliance_broken;
    public StatsAiUseArmyDisband army_disband;
    public StatsAiUseFoundLeague found_league;
    public StatsAiUseJoinLeague join_league;
    public StatsAiUseFalseIntel false_intel;
    public StatsAiUseVassalWard vassal_ward;
    public StatsAiUseCrownTake crown_take;
    public StatsAiUseTribeHire tribe_hire;
    public StatsAiUseSeparatePeace separate_peace;
    public StatsAiUseHouseImprisoned house_imprisoned;
    public StatsAiUseGpAction gp_action;
    public StatsAiUseGpSphere gp_sphere;
    public StatsAiUsePrivateWarAllow private_war_allow;
    public StatsAiUseWarDeclaredNoCb war_declared_no_cb;
    public StatsAiUseBribeBaron bribe_baron;
    public StatsAiUseGpGuarantee gp_guarantee;
    public StatsAiUseGpDemandTribute gp_demand_tribute;
    public StatsAiUsePrivateWarForbid private_war_forbid;
    public StatsAiUseVassalTributeSet vassal_tribute_set;
    public StatsAiUseTribeAnnex tribe_annex;
    public StatsAiUseRivalChanged rival_changed;
    public StatsAiUseExposeFabrication expose_fabrication;
    public StatsAiUsePrivateWarArbitrate private_war_arbitrate;
    public StatsAiUseCoronation coronation;
    public StatsAiUseCoalitionJoin coalition_join;
    public StatsAiUseGovernmentChange government_change;
    public StatsAiUseHolyKnights holy_knights;
    public StatsAiUseVassalAnnexStart vassal_annex_start;
    public StatsAiUseVassalRelease vassal_release;
    public StatsAiUseArmySplit army_split;
    public StatsAiUseExcommunicate excommunicate;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseTitleGranted
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseSuccessionLaw
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseProposal
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseTribeMarry
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseRivalNamed
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseRecruit
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseHouseDemandAnswered
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseMarketBuy
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseTribeGift
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseFestival
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseHouseGift
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseScout
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseAgentsAssigned
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseHouseMarriage
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseSabotage
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseStealTech
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseTribeHorse
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseFabricateClaim
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseWarDeclared
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseWarDeclaredWithCb
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseWarPlanCancelled
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUsePeaceMade
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseCultureAccepted
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseMissionaries
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseRankCoronation
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseGarrisonHot
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseTolerance
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseFederationWar
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseArmyMerge
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseFeudMarriage
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseKingsPeace
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseAllianceBroken
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseArmyDisband
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseFoundLeague
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseJoinLeague
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseFalseIntel
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseVassalWard
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseCrownTake
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseTribeHire
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseSeparatePeace
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseHouseImprisoned
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseGpAction
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseGpSphere
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUsePrivateWarAllow
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseWarDeclaredNoCb
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseBribeBaron
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseGpGuarantee
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseGpDemandTribute
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUsePrivateWarForbid
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseVassalTributeSet
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseTribeAnnex
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseRivalChanged
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseExposeFabrication
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUsePrivateWarArbitrate
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseCoronation
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseCoalitionJoin
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseGovernmentChange
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseHolyKnights
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseVassalAnnexStart
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseVassalRelease
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseArmySplit
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsAiUseExcommunicate
{
    public double n;
    public NumMap by;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class StatsPeace
{
    public double n;
    public double multi;
    public NumMap clauses;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class EventsState
{
    public List<object> active;
    public OMap<double> cooldown;
    public List<QueuedEvent> queued;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Victory
{
    public List<VictoryAchieved> achieved;
    public double? defeated;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class HolySites
{
    public int pid;
    public string faith;
    public int? holder;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}




public sealed partial class League
{
    public int leader;
    public List<int> members;
    public double since;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class House
{
    public string id;
    public int kingdomId;
    public string name;
    public int headId;
    public double renown;
    public string specialty;
    public string goal;
    public double loyalty;
    public List<HousesGifts> gifts;
    public List<HousesGrievances> grievances;
    public bool seat;
    public string title;
    public bool imprisoned;
    public double conspiracy;
    public HouseDemand demand;
    public double wealth;
    public double? loyalSince;
    public double founded;
    public bool feud;
    public HouseMarriage marriage;
    public OMap<double> grudges;
    public bool gone;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class HousesGifts
{
    public double v;
    public double from;
    public double until;
    public string why;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class HousesGrievances
{
    public double v;
    public double from;
    public double until;
    public string why;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Tribe
{
    public int id;
    public string name;
    public string kind;
    public int? camp;
    public IdMap<double> goodwill;
    public IdMap<double> rel;
    public TribeHire hired;
    public TribeMarriage married;
    public double? rebuildAt;
    public int? settled;
    public TribePaidRaid paidRaid;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}
public sealed class TribeHire { public int by; public double until; public int army; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
public sealed class TribeMarriage { public int kid; public double day; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }
public sealed class TribePaidRaid { public int by; public int target; public double until; [JsonExtensionData] public Dictionary<string, JsonElement> extra; }

public sealed partial class FogSeen
{
    public List<double> owner;
    public List<double> day;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class CoinBook
{
    public bool ready;
    public double start;
    public double pool;
    public double minted;
    public double abroadIn;
    public double abroadOut;
    public double worn;
    public double created;
    public double voided;
    public object year;
    public double baseCoin;
    public double baseValue;
    public double @base;
    public double? abroad;
    public double lastForeign;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Fcache
{
    public double day;
    public IdMap<double> f;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class Power
{
    public double key;
    public IdMap<double> scores;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class AiConquests
{
    public List<AiConquest> open;
    public double rose;
    public double held;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class PrisonerReturns
{
    public double k;
    public NumMap units;
    public double day;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class MarketGood
{
    public double price;
    public double stock;
    public double eq;
    public List<double> hist;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}

public sealed partial class ProvinceModifier
{
    public string id;
    public string name;
    public double happiness;
    public double until;
    [JsonExtensionData] public Dictionary<string, JsonElement> extra;
}
