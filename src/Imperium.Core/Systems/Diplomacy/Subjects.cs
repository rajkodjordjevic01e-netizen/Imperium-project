namespace Imperium.Sim;

/// <summary>diplomacy/subjects.js: vassal types and liberty, peaceful annexation, federation council,
/// cohesion, vault and Federation Army.</summary>
public static partial class Subjects
{
    // ---------------------------------------------------------------- vassals
    public static string vtypeOf(Treaty t) => t?.data?.vtype != null && VASSAL_TYPES[t.data.vtype] != null ? t.data.vtype : "feudal";
    public static Treaty vassalTreaty(World state, int overlord, int vassal)
    {
        foreach (var t in state.treaties) if (t.type == "vassal" && t.a == overlord && t.b == vassal) return t;
        return null;
    }
    public static double tributeRate(Treaty t) => Math.Max(0, VASSAL_TYPES[vtypeOf(t)].rate + Or(t.data.rateAdj, 0));

    public static Houses.Loyalty vassalLoyalty(World state, Treaty t)
    {
        var O = state.kingdoms[t.a]; var V = state.kingdoms[t.b];
        double ratio = Standing.powerScore(state, V.id) / Math.Max(0.01, Standing.powerScore(state, O.id));
        var op = Relations.rel(state, V.id, O.id);
        bool marriage = state.treaties.Any(x => x.type == "marriage" && ((x.a == O.id && x.b == V.id) || (x.a == V.id && x.b == O.id)));
        bool ward = t.data.ward is double w && w != 0 && state.chars[(int)w]?.alive == true;
        return Houses.loyaltyFormula(new Houses.LoyaltyIn
        {
            @base = 75, attitude = Round(op.trust * 0.3 - op.hostility * 0.4), cultureMatch = V.culture == O.culture, faithMatch = V.religion == O.religion,
            gifts = Round(Or(t.data.gifts, 0)),
            extra = new()
            {
                ("Their power against yours", -Math.Min(VASSALS["powerCap"], VASSALS["powerTerm"] * ratio)), ("Tribute", -Round(tributeRate(t) * 100)),
                ("Overlord prestige", Math.Min(15, Round(Or(O.prestige, 0) / 10))), ("Overlord at war", Wars.warsOf(state, O.id).Count > 0 ? -10 : 0),
                ("Royal marriage", marriage ? 8 : 0), ("Heir held as a ward", ward ? 10 : 0), ("March: trusted with a border", vtypeOf(t) == "march" ? 5 : 0),
            },
        });
    }
    public static Res setVassalType(World state, Kingdom k, int vid, string type)
    {
        var t = vassalTreaty(state, k.id, vid); if (t == null || type == null || VASSAL_TYPES[type] == null) return Res.No("Not your vassal.");
        t.data.vtype = type; t.data.rateAdj = 0; state.kingdoms[vid].modsDirty = true; return Res.Ok();
    }
    public static Res changeTribute(World state, Kingdom k, int vid, int dir)
    {
        var t = vassalTreaty(state, k.id, vid); if (t == null) return Res.No("Not your vassal.");
        if (vtypeOf(t) == "march") return Res.No("A March pays no tribute.");
        t.data.rateAdj = Clamp(Or(t.data.rateAdj, 0) + (dir > 0 ? 0.05 : -0.05), -VASSAL_TYPES[vtypeOf(t)].rate, 0.15);
        return Res.Ok();
    }
    public static Res demandWard(World state, Kingdom k, int vid)
    {
        var t = vassalTreaty(state, k.id, vid); if (t == null) return Res.No("Not your vassal.");
        var V = state.kingdoms[vid]; var heir = Chars.livingOf(state, vid).FirstOrDefault(c => c.dynasty == V.dynasty && c.id != V.rulerId);
        if (heir == null) return Res.No("They have no heir to send.");
        if (vassalLoyalty(state, t).value < 40) return Res.No("They are too restless to hand over their heir.");
        t.data.ward = heir.id; History.chronicle(state, "vassal", $"{heir.name} of {V.name} was sent to the court of {k.name} as a ward.", new[] { k.id, vid }, 1);
        return Res.Ok();
    }
    /// <summary>Does this vassal send troops to its overlord's war? (liberty over 50: no; Tributary never; March only in defence)</summary>
    public static bool vassalJoins(World state, Treaty t, bool overlordAttacking)
    {
        var V = state.kingdoms[t.b]; if (Or(V.liberty, 0) > VASSALS["noTroopsAbove"]) return false;
        var ty = vtypeOf(t); if (ty == "tributary") return false; if (ty == "march" && overlordAttacking) return false;
        return true;
    }
    public static Res canIntegrate(World state, Kingdom k, int vid)
    {
        var t = vassalTreaty(state, k.id, vid); if (t == null) return Res.No("Not your vassal.");
        if (t.data.annexStart != null) return Res.No("Integration is under way.");
        double yrs = t.data.loyalSince == null ? 0 : (state.day - t.data.loyalSince.Value) / DAYS_PER_YEAR;
        if (yrs < VASSALS["annexYears"]) return Res.No($"Needs 10 years at liberty under 30 ({ToFixed(yrs, 1)} so far).");
        return Res.Ok();
    }
    public static Res startIntegration(World state, Kingdom k, int vid)
    {
        var c = canIntegrate(state, k, vid); if (!c.ok) return c;
        vassalTreaty(state, k.id, vid).data.annexStart = state.day;
        History.chronicle(state, "annexation", $"{k.name} began integrating {state.kingdoms[vid].name}.", new[] { k.id, vid }, 2);
        return Res.Ok();
    }

    public static void vassalsMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("vassalsMonthly");
        foreach (var t in state.treaties.Where(x => x.type == "vassal").ToList())
        {
            var O = state.K(t.a); var V = state.K(t.b);
            if (O?.alive != true || V?.alive != true) continue;
            t.data.vtype = vtypeOf(t);
            if (aiControlled(O) && !t.data.aiTyped) { t.data.vtype = AiAnswers.vassalType(state, O, V); t.data.aiTyped = true; }
            var L = vassalLoyalty(state, t);
            V.liberty = 100 - L.value; V.libertyParts = L.Parts();
            if (t.data.gifts != 0) t.data.gifts *= 0.97;
            if (V.liberty < VASSALS["annexBelow"]) t.data.loyalSince = t.data.loyalSince ?? state.day; else t.data.loyalSince = null;
            if (t.data.annexStart != null)
            {
                if (V.liberty >= 50) { t.data.annexStart = null; History.chronicle(state, "annexation", $"{V.name} resisted integration into {O.name}.", new[] { O.id, V.id }, 2); }
                else if (state.day - t.data.annexStart.Value >= VASSALS["annexDuration"])
                {
                    History.chronicle(state, "annexation", $"{V.name} was peacefully integrated into {O.name}.", new[] { O.id, V.id }, 3);
                    foreach (var pid in V.provinces.ToList()) Wars.transferProvince(state, state.provinces[pid], O.id, "annexation");
                    continue;
                }
            }
        }
    }

    // ---------------------------------------------------------------- federations
    public static Federation initFederation(Federation f)
    {
        FedRules.ensureFed(f);
        f.cohesion ??= FEDERATION.cohesionStart;
        f.vault ??= new Vault { level = 0, gold = 0, deposits = new IdMap<double>() };
        return f;
    }
    static double fedPower(World state, Federation f) { double s = 0; foreach (var m in f.members) s += Standing.powerScore(state, m); return s; }
    static double sumMap(IdMap<double> m) { double s = 0; if (m != null) foreach (var kv in m) s += kv.Value; return s; }
    /// <summary>Council vote: power-weighted plus weight for voluntary deposits. Returns yes share 0-1.</summary>
    public static double councilVote(World state, Federation f, Func<int, bool> want)
    {
        double yes = 0, tot = 0;
        double depTot = Or(sumMap(f.vault?.deposits), 1);
        foreach (var m in f.members)
        {
            double w = Standing.powerScore(state, m) + 0.5 * (Or(f.vault?.voluntary?[m] ?? 0, 0) / depTot) * f.members.Count;
            tot += w; if (want(m)) yes += w;
        }
        return tot != 0 ? yes / tot : 0;
    }
    public static double vaultCap(Federation f) => FedRules.vaultCapOf(f);
    public static double fedArmyCap(Federation f) => FedRules.fedArmyCapOf(f);
    /// <summary>2.0.1: a federation that ends takes its army with it (the general goes home).</summary>
    public static void disbandFedArmy(World state, Federation f)
    {
        var a = fedArmy(state, f); f.armyId = null; if (a == null || a.fed != f.id) return; Armies.releaseGeneral(state, a); state.armies.Remove(a.id); f.armyId = null;
    }
    public static Army fedArmy(World state, Federation f) => f.armyId != null ? state.armies[f.armyId.Value] : null;

    public static Res deposit(World state, Kingdom k, double gold)
    {
        var f = Treaties.federationOf(state, k.id); if (f == null) return Res.No("Not in a federation.");
        initFederation(f); gold = Js.Min(gold, k.res["gold"], Math.Max(0, vaultCap(f) - f.vault.gold)); if (!(gold > 0)) return Res.No("The vault is full.");
        Coin.book(state, k, -gold); f.vault.gold += gold; f.vault.deposits[k.id] = Or(f.vault.deposits[k.id], 0) + gold;
        f.vault.voluntary ??= new IdMap<double>(); f.vault.voluntary[k.id] = Or(f.vault.voluntary[k.id], 0) + gold;
        return Res.Ok();
    }
    /// <summary>The host capital falls: the conqueror loots 30% of the vault. Called from transferProvince.</summary>
    public static void sackVault(World state, Province p, int? conqueror)
    {
        if (Vaults.on(state)) return; // 2.2: the vault is its own building (Vaults)
        foreach (var f in state.federations)
        {
            if (state.K(f.leader)?.capital != p.id || f.vault == null || f.vault.gold == 0 || double.IsNaN(f.vault.gold)) continue;
            double g = f.vault.gold * FEDERATION.sackShare; f.vault.gold -= g;
            var CK = state.K(conqueror);
            if (conqueror != null && CK != null) Coin.book(state, CK, g); else Coin.toPool(state, g);
            f.vault.looted = state.day;
            var ks = new List<int>(); if (conqueror != null) ks.Add(conqueror.Value); ks.Add(f.leader);
            History.chronicle(state, "federation", $"{(CK?.name is string n && n != "" ? n : "Enemies")} sacked the vault of the {f.name} ({Str(Round(g))} gold).", ks, 3);
        }
    }
    static void splitFederation(World state, Federation f, string why)
    {
        if (Vaults.on(state))
        {
            Vaults.split(state, f);
            state.federations = state.federations.Where(x => x != f).ToList();
            History.chronicle(state, "federation", $"The {f.name} broke apart ({why}); its vault and army were shared out equally.", f.members, 3);
            return;
        }
        double tot = Or(sumMap(f.vault.deposits), 1);
        {
            double paid = 0;
            foreach (var m in f.members) if (state.K(m)?.alive == true) { double g = f.vault.gold * Or(f.vault.deposits[m], 0) / tot; Coin.book(state, state.kingdoms[m], g); paid += g; }
            Coin.toPool(state, f.vault.gold - paid); f.vault.gold = 0;
        }
        disbandFedArmy(state, f);
        state.federations = state.federations.Where(x => x != f).ToList();
        History.chronicle(state, "federation", $"The {f.name} broke apart ({why}); its vault was shared out by deposits.", f.members, 3);
    }
    public static void federationsMonthly(World state, Rng rng)
    { using var __prof = Imperium.Core.Prof.S("federationsMonthly");
        // 2.0.1: a Federation Army exists only while its federation does, and always answers to the current president.
        // One left behind by a federation that ended some other way than a split is disbanded; it never passes to a realm.
        List<int> orphans = null;
        foreach (var a in state.armies.ValuesFast())
        {
            if (a.fed is not int fid) continue;
            Federation f = null; foreach (var x in state.federations) if (x.id == fid) { f = x; break; }
            if (f == null || f.armyId != a.id) (orphans ??= new()).Add(a.id);
            else if (a.owner != f.leader && state.K(f.leader)?.alive == true) a.owner = f.leader;
        }
        if (orphans != null) foreach (var id in orphans) { var a = state.armies[id]; if (a?.general != null) Armies.releaseGeneral(state, a); state.armies.Remove(id); }
        foreach (var f in state.federations.ToList())
        {
            initFederation(f);
            f.members = f.members.Where(m => state.K(m)?.alive == true).ToList();
            if (f.members.Count < 2) { splitFederation(state, f, "too few members"); continue; }
            Vaults.monthly(state, f);
            int? elected = f.elected != null && f.elected.until > state.day && f.members.Contains(f.elected.kid) ? f.elected.kid : null;
            int? disgraced = f.disgraced != null && f.disgraced.until > state.day ? f.disgraced.kid : null;
            int pres = elected ?? f.members.Where(m => m != disgraced || f.members.Count == 1).OrderByDescending(m => Standing.powerScore(state, m)).First();
            if (pres != f.leader) { f.leader = pres; var a = fedArmy(state, f); if (a != null) a.owner = pres; }
            FedRules.fedMonthly(state, f); FedRules.fedAiMonthly(state, f);
            double d = FEDERATION.baseGain + FEDERATION.perVault * f.vault.level / 5;
            for (int i = 0; i < f.members.Count; i++) for (int j = i + 1; j < f.members.Count; j++) if (Relations.opinion(state, f.members[i], f.members[j]) < -20) d += FEDERATION.rivalry;
            double tp = Or(fedPower(state, f), 1); if (f.members.Any(m => Standing.powerScore(state, m) / tp > FEDERATION.dominantShare)) d += FEDERATION.dominant;
            f.cohesion = Clamp(f.cohesion.Value + d, FedRules.hasMilestone(f, FED.at["cohesionFloor"]) ? FED.cohesionFloor : 0, 100);
            if (FedRules.hasMilestone(f, FED.at["bailouts"]))
                foreach (var m in f.members)
                {
                    var K = state.kingdoms[m];
                    if (K.res["gold"] < -500 && f.vault.gold > 2000 && councilVote(state, f, x => x == m || Relations.opinion(state, x, m) > 0) > 0.5)
                    {
                        double g = Math.Min(f.vault.gold * 0.25, -K.res["gold"]); f.vault.gold -= g; Coin.book(state, K, g);
                        History.chronicle(state, "federation", $"The {f.name} bailed out {K.name} ({Str(Round(g))} gold).", f.members, 1);
                    }
                }
            fedArmyMonthly(state, f);
            if (f.cohesion < FEDERATION.splitBelow) splitFederation(state, f, "cohesion collapsed");
        }
    }
    static void fedArmyMonthly(World state, Federation f)
    {
        var P = state.kingdoms[f.leader]; var a = fedArmy(state, f);
        var fedWar = Wars.warsOf(state, f.leader).FirstOrDefault(w => w.fed == f.id);
        if (a != null && state.armies[a.id] == null) { f.armyId = null; a = null; }
        if (a != null)
        {
            double n = Combat.unitCount(a.units), up = n * FEDERATION.upkeepPerMan;
            if (f.vault.gold >= up) { f.vault.gold -= up; Coin.toPeople(state, P, up); }
            else foreach (var t in a.units.Keys()) a.units[t] = Math.Floor(a.units[t] * (1 - FEDERATION.emptyDesertion));
            if (fedWar == null && a.path.Count == 0) { state.armies.Remove(a.id); f.armyId = null; return; }
        }
        if (fedWar == null) return;
        double cap = fedArmyCap(f), have = a != null ? Combat.unitCount(a.units) : 0;
        double want = Math.Min(cap - have, Math.Floor(f.vault.gold / FEDERATION.recruitCostPerMan / 2));
        if (want < 200) return;
        double tot = Or(sumMap(f.vault.deposits), 1);
        double raised = 0;
        foreach (var m in f.members)
        {
            var K = state.kingdoms[m]; double share = Math.Floor(want * Or(f.vault.deposits[m], 0) / tot);
            var p = state.provinces[K.capital]; double take = Math.Min(share, Math.Floor(Strata.peasants(p) * 0.01)); // 2.0.1: peasants only (taking from all pop could leave fewer people than nobles) if (take <= 0) continue;
            p.pop -= take; raised += take;
        }
        if (raised < 100) return;
        f.vault.gold -= raised * FEDERATION.recruitCostPerMan; Coin.toPeople(state, P, raised * FEDERATION.recruitCostPerMan);
        if (a == null)
        {
            a = new Army { id = state.nextId++, owner = f.leader, name = $"{f.name} Army", units = new NumMap(), loc = P.capital, path = new List<int>(), progress = 0, general = null, morale = 100, formation = "balanced", stance = "attack", task = null, supply = 1, home = P.capital, created = state.day, fed = f.id };
            state.armies[a.id] = a; f.armyId = a.id;
        }
        a.units["spearman"] = Or(a.units["spearman"], 0) + Round(raised * 0.5); a.units["archer"] = Or(a.units["archer"], 0) + Round(raised * 0.3); a.units["light_cavalry"] = Or(a.units["light_cavalry"], 0) + Round(raised * 0.2);
    }
    public static Wars.WarRes federationWar(World state, Kingdom k, int target, string kind = "realm") => FedRules.proposeFedWar(state, k, kind, target);
    public static bool admissionPasses(World state, Federation f, int kid) => councilVote(state, f, m => Relations.opinion(state, m, kid) > 0) > 0.5;

    /// <summary>Modifiers: March defence, common market (half market fees).</summary>
    public static void subjectMods(World state, Kingdom k, Modifiers.Put put)
    {
        Treaty t = null; foreach (var x in state.treaties) if (x.type == "vassal" && x.b == k.id) { t = x; break; }
        if (t != null && vtypeOf(t) == "march") put("March vassal", "unitHp", VASSAL_TYPES["march"].defense ?? double.NaN);
        var f = Treaties.federationOf(state, k.id);
        if (f != null) { bool ft = FedRules.hasMilestone(f, FED.at["freeTrade"]); put(ft ? "Federation: no market fee (vault 2)" : "Federation common market", "marketFee", -Market.baseFee * (ft ? 1 : FEDERATION.marketFee)); }
        if (f != null && FedRules.hasMilestone(f, FED.at["trade"])) put("Federation trade (vault 9)", "trade", FED.trade);
    }
}
