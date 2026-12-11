namespace Imperium.Sim;

/// <summary>military/combat.js: field battle and assault resolution (three fronts, reserve, archer and siege lines).</summary>
public static partial class Combat
{
    public static readonly HashSet<string> HEAVY_INF = new() { "swordsman", "pikeman", "man_at_arms" };
    public static class COMBAT { public const double maxRounds = 9, rangedRounds = 2, fatigue = 4, fleeThreshold = 45, flankBonus = 0.2, pursuit = 0.12, defenseScale = 22, damageScale = 1.0, towerDamage = 1; }

    static double M(NumMap m, string k) => Or(m?.Get(k, 0) ?? 0, 0);

    public sealed class Side
    {
        public NumMap units, mods; public string formation; public Character general; public double? morale;
        // working state
        internal Zones z; internal NumMap losses = new(); internal NumMap gen; internal double unitMorale, start, startStr, cur, lossFrac, mor; internal bool generalSlain;
    }
    public sealed class Fort { public double level, wallHp, wallMax, towers, defBonus; }
    public sealed class Ctx { public string terrain; public bool river; public bool pass; public Fort fort; public bool assault; }

    static double classMult(Side side, string cls)
    {
        var m = side.mods;
        if (cls == "infantry") return 1 + M(m, "infAtt");
        if (cls == "ranged") return (1 + M(m, "rangedAtt")) * Or(FORMATIONS[side.formation ?? ""]?.rangedBonus ?? 0, 1);
        if (cls == "cavalry") return 1 + M(m, "cavAtt");
        return 1 + M(m, "siegeDmg") * 0.5;
    }
    public static NumMap generalEffects(Character c)
    {
        var g = NumMap.Of(("att", 0), ("morale", 0), ("flank", 0), ("siegeDmg", 0));
        if (c == null) return g;
        g["att"] += c.skills["martial"] * 0.012; g["morale"] += Math.Floor(c.skills["martial"] / 3);
        foreach (var t in c.traits) { var e = TRAITS[t]?.general; if (e != null) foreach (var kv in e) g[kv.Key] = Or(g[kv.Key], 0) + kv.Value; }
        if (c.spec == "martial") g["att"] += 0.05;
        return g;
    }
    /// <summary>Estimate an army's fighting strength (AI and UI).</summary>
    public static double strength(NumMap units, NumMap mods = null, bool siege = false)
    {
        if (units == null) return 0;
        if (units.memoV == units.Version && units.memoMods == mods && units.memoSiege == siege && (mods == null || units.memoModsV == mods.Version)) return units.memoVal;
        double r = strengthRaw(units, mods, siege);
        units.memoV = units.Version; units.memoMods = mods; units.memoModsV = mods?.Version ?? 0; units.memoSiege = siege; units.memoVal = r;
        return r;
    }
    static double strengthRaw(NumMap units, NumMap mods, bool siege)
    {
        double s = 0;
        foreach (var kv in units)
        {
            var d = UNITS[kv.Key]; double n = kv.Value; if (d == null || n == 0 || double.IsNaN(n)) continue;
            if (d.cls == "siege" && !siege) { s += n * 2; continue; }
            double am = d.cls == "infantry" ? 1 + M(mods, "infAtt") : d.cls == "ranged" ? 1 + M(mods, "rangedAtt") : d.cls == "cavalry" ? 1 + M(mods, "cavAtt") : 1;
            s += n * Math.Sqrt(d.att * am * (d.hp * (1 + M(mods, "unitHp"))) * (1 + d.def / COMBAT.defenseScale)) * (siege && d.wallDmg is double wd && wd != 0 ? 1 + wd / 5 : 1);
        }
        return Round(s);
    }
    public static double unitCount(NumMap units) { double n = 0; if (units != null) foreach (var kv in units) n += Or(kv.Value, 0); return n; }

    internal sealed class Zones
    {
        public NumMap left = new(), centre = new(), right = new(), reserve = new(), ranged = new(), siege = new(), guard = new();
        public NumMap this[string f] => f switch { "left" => left, "centre" => centre, "right" => right, "reserve" => reserve, "ranged" => ranged, "siege" => siege, "guard" => guard, _ => null };
        public NumMap[] All => new[] { left, centre, right, reserve, ranged, siege, guard };
    }
    static Zones deploy(Side side)
    {
        var f = FORMATIONS[side.formation ?? ""] ?? FORMATIONS["balanced"];
        var z = new Zones();
        foreach (var kv in side.units)
        {
            string t = kv.Key; double n = kv.Value; if (n == 0 || double.IsNaN(n)) continue; var cls = UNITS[t].cls;
            if (t == "bodyguard") { z.guard[t] = n; continue; }
            if (cls == "ranged") { z.ranged[t] = n; continue; }
            if (cls == "siege") { z.siege[t] = n; continue; }
            double fl = cls == "cavalry" ? Math.Min(0.8, (f.left + f.right) * 2) : f.left + f.right;
            double res = f.reserve;
            double l = Math.Floor(n * fl / 2), r = Math.Floor(n * fl / 2), rs = Math.Floor(n * res);
            z.left[t] = l; z.right[t] = r; z.reserve[t] = rs; z.centre[t] = n - l - r - rs;
        }
        return z;
    }
    static double zoneCount(NumMap zone) { double n = 0; foreach (var kv in zone) n += kv.Value; return n; }
    static double zoneDef(NumMap zone) { double n = 0, d = 0; foreach (var kv in zone) { n += kv.Value; d += kv.Value * UNITS[kv.Key].def; } return n != 0 ? d / n : 0; }

    static double attackDamage(Side side, NumMap zone, NumMap targetZone, double mult, Rng rng, bool ranged = false)
    {
        double tn = zoneCount(targetZone); if (tn == 0 || double.IsNaN(tn)) return 0;
        var comp = new NumMap(); foreach (var kv in targetZone) { var c = UNITS[kv.Key].cls; comp[c] = Or(comp[c], 0) + kv.Value / tn; }
        double dmg = 0; double zd = zoneDef(targetZone) / COMBAT.defenseScale;
        foreach (var kv in zone)
        {
            string t = kv.Key; double n = kv.Value; if (n == 0 || double.IsNaN(n)) continue; var d = UNITS[t];
            double bonus = 0;
            foreach (var cc in comp)
            {
                double b = d.bonus != null && d.bonus.Has(cc.Key) ? Or(d.bonus[cc.Key], 1) : 1;
                double ac = M(side.mods, "antiCav");
                bonus += cc.Value * b * (cc.Key == "cavalry" && ac != 0 && d.bonus != null && Or(d.bonus["cavalry"], 0) != 0 ? 1 + ac : 1);
            }
            double a = d.att * n * bonus * classMult(side, d.cls) * (HEAVY_INF.Contains(t) ? 1 + M(side.mods, "heavyInf") : 1)
                * (t == "light_cavalry" ? 1 + M(side.mods, "lightCavAtt") : t == "spearman" ? 1 + M(side.mods, "spearAtt") : 1) * (d.holy ? 1 + M(side.mods, "holyOrder") : 1);
            bool volleys = d.volleys is double v && v != 0;
            if (ranged && volleys) a *= 1; else if (ranged) a = 0;
            dmg += d.pierce is double pc && pc != 0 ? a * (1 + zd) / (1 + zd * (1 - pc)) : a;
        }
        return dmg * mult * (1 + side.gen["att"]) * COMBAT.damageScale * (0.9 + 0.2 * rng.Next()) / (1 + zd);
    }
    static void applyDamage(Side side, NumMap zone, double dmg, NumMap losses)
    {
        double hpm = 1 + M(side.mods, "unitHp");
        double pool = 0; foreach (var kv in zone) pool += kv.Value * UNITS[kv.Key].hp * hpm;
        if (pool <= 0 || dmg <= 0) return;
        foreach (var t in zone.Keys())
        {
            var U = UNITS[t];
            double share = zone[t] * U.hp * hpm / pool / (U.holy ? 1 + M(side.mods, "holyOrder") : 1);
            double killed = Math.Min(zone[t], Round(dmg * share / (U.hp * hpm)));
            zone[t] -= killed; losses[t] = Or(losses[t], 0) + killed;
        }
    }
    public static double avgUnitMorale(NumMap units)
    {
        double n = 0, m = 0;
        foreach (var kv in units) { double c = Or(kv.Value, 0); n += c; m += c * Or(UNITS[kv.Key]?.morale ?? 0, 65); }
        return n != 0 ? m / n : 65;
    }

    static readonly string[] FRONTS = { "left", "centre", "right" };
    /// <summary>Resolve a battle between attacker a and defender d.</summary>
    public static BattleReport resolveBattle(Side a, Side d, Ctx ctx, Rng rng)
    {
        var T = TERRAIN[ctx.terrain ?? ""] ?? TERRAIN["plains"];
        Side mk(Side s) => new Side { units = s.units.Clone(), mods = s.mods ?? new NumMap(), formation = s.formation, general = s.general, morale = s.morale, gen = generalEffects(s.general) };
        var A = mk(a); var D = mk(d); var sides = new[] { A, D };
        foreach (var s in sides) { if (s.general != null) s.units["bodyguard"] = GUARD_SIZE; s.unitMorale = avgUnitMorale(s.units); }
        foreach (var s in sides)
        {
            s.z = deploy(s);
            s.mor = Clamp((s.morale ?? 100) + s.gen["morale"] + M(s.mods, "morale") + M(s.mods, "holyOrderMorale") * Or(s.units["holy_knight"], 0) / Math.Max(1, unitCount(s.units)), 10, 160);
            s.start = unitCount(s.units); s.startStr = strength(s.units, s.mods);
        }
        if (LegendaryGeneral.has(A.general) || LegendaryGeneral.has(D.general))
        {   // 2.2.3: a Legendary General lifts his own side's morale and shakes the enemy's at battle start
            A.mor = Clamp(A.mor * LegendaryGeneral.moraleMult(A.general, D.general), 10, 160);
            D.mor = Clamp(D.mor * LegendaryGeneral.moraleMult(D.general, A.general), 10, 160);
        }
        double defMult = (T.defense ?? double.NaN) * (ctx.river ? RIVER_MODS["defenseAcross"] : 1) * (ctx.pass ? 1.1 : 1);
        double wallRatio = ctx.fort != null && ctx.fort.wallMax != 0 && !double.IsNaN(ctx.fort.wallMax) ? Clamp(ctx.fort.wallHp / ctx.fort.wallMax, 0, 1) : 0;
        double fortMult = ctx.fort != null ? 1 + (ctx.fort.defBonus - 1) * (0.35 + 0.65 * wallRatio) : 1;
        double hill = ctx.terrain == "hills" || ctx.terrain == "mountains" ? 1 + M(D.mods, "hillDef") : 1;
        double multAtt = 1 / (defMult * fortMult * hill), multDef = 1;
        double cavMult = T.cavalry ?? double.NaN; double tarch = T.archer ?? double.NaN;
        double archMultAtt = tarch < 1 ? tarch : 1, archMultDef = tarch > 1 ? tarch : 1;
        var log = new List<NumMap>();
        double rounds = 0; string winner = null, reason = "";
        for (int r = 1; r <= COMBAT.maxRounds; r++)
        {
            rounds = r;
            for (int si = 0; si < 2; si++)
            {
                var S = sides[si]; var O = sides[1 - si]; double m = si == 0 ? multAtt : multDef;
                double oppFrontTotal = 0; foreach (var f in FRONTS) oppFrontTotal += zoneCount(O.z[f]);
                double rangedMult = (r <= COMBAT.rangedRounds ? 1 : 0.5) * (si == 0 ? archMultAtt : archMultDef) * (si == 1 && ctx.fort != null && wallRatio > 0 ? 2.5 : 1);
                var targetFront = oppFrontTotal > 0 ? FRONTS : new[] { "ranged" };
                foreach (var f in targetFront)
                {
                    var tz = O.z[f]; double share = oppFrontTotal > 0 ? zoneCount(tz) / oppFrontTotal : 1;
                    double dmg = attackDamage(S, S.z.ranged, tz, m * rangedMult * share, rng, true); applyDamage(O, tz, dmg, O.losses);
                }
                if (zoneCount(S.z.siege) != 0)
                {
                    var zs = new[] { "left", "centre", "right", "ranged", "siege" }.Where(f => zoneCount(O.z[f]) != 0).ToList();
                    foreach (var f in zs) { double dmg = attackDamage(S, S.z.siege, O.z[f], m * 0.6 / zs.Count, rng, true); applyDamage(O, O.z[f], dmg, O.losses); }
                }
                if (r > COMBAT.rangedRounds - 1)
                {
                    foreach (var f in FRONTS)
                    {
                        if (zoneCount(S.z[f]) == 0) continue;
                        var target = O.z[f]; double flank = 1;
                        if (zoneCount(target) == 0)
                        {
                            var alt = zoneCount(O.z.centre) != 0 ? O.z.centre : zoneCount(O.z.ranged) != 0 ? O.z.ranged : zoneCount(O.z.siege) != 0 ? O.z.siege : null;
                            if (alt == null) continue; target = alt; flank = 1 + COMBAT.flankBonus + M(S.mods, "flank") + Or(S.gen["flank"], 0);
                        }
                        double zm = m * flank;
                        double cav = 0, tot = 0; foreach (var kv in S.z[f]) { tot += kv.Value; if (UNITS[kv.Key].cls == "cavalry") cav += kv.Value; }
                        if (tot != 0) zm *= 1 + (cavMult - 1) * (cav / tot);
                        if (ctx.assault && si == 0) zm *= 0.85;
                        double dmg = attackDamage(S, S.z[f], target, zm, rng); applyDamage(O, target, dmg, O.losses);
                    }
                }
            }
            if (ctx.fort != null && ctx.assault && ctx.fort.towers != 0 && !double.IsNaN(ctx.fort.towers))
            {
                var zs = new[] { "centre", "left", "right", "siege", "ranged" }.Where(f => zoneCount(A.z[f]) != 0).ToList();
                if (zs.Count > 0) applyDamage(A, A.z[zs[0]], ctx.fort.towers * 12 * COMBAT.towerDamage * (0.5 + 0.5 * wallRatio), A.losses);
            }
            foreach (var S in sides)
                foreach (var f in new[] { "centre", "left", "right" })
                    if (zoneCount(S.z[f]) == 0 && zoneCount(S.z.reserve) != 0)
                    {
                        double n = zoneCount(S.z.reserve);
                        foreach (var t in S.z.reserve.Keys())
                        {
                            double mv = Math.Ceiling(S.z.reserve[t] * 0.6);
                            S.z[f][t] = Or(S.z[f][t], 0) + mv;
                            S.z.reserve[t] -= mv;
                        }
                        if (n != 0) break;
                    }
            foreach (var S in sides)
            {
                double cur = 0; foreach (var zz in S.z.All) cur += zoneCount(zz);
                double lossFrac = 1 - cur / Math.Max(1, S.start);
                S.mor -= (COMBAT.fatigue + rng.Int(-2, 2) + lossFrac * 9) * 65 / S.unitMorale;
                var O = S == A ? D : A; int turned = 0; foreach (var f in FRONTS) if (zoneCount(S.z[f]) == 0 && zoneCount(O.z[f]) != 0) turned++;
                if (turned >= 2) S.mor -= turned >= 3 ? 6 : 2.5;
                if (S.general != null && zoneCount(S.z.guard) != 0) S.mor += 1;
                S.cur = cur; S.lossFrac = lossFrac;
            }
            log.Add(NumMap.Of(("r", r), ("a", Round(A.mor)), ("d", Round(D.mor)), ("aLeft", A.cur), ("dLeft", D.cur)));
            double melee(Side S) { double s2 = 0; foreach (var f in new[] { "left", "centre", "right", "reserve" }) s2 += zoneCount(S.z[f]); return s2; }
            if (A.cur == 0 || (melee(A) == 0 && melee(D) > 0 && r > COMBAT.rangedRounds)) { winner = "defender"; reason = "Attacking army destroyed"; break; }
            if (D.cur == 0 || (melee(D) == 0 && melee(A) > 0 && r > COMBAT.rangedRounds)) { winner = "attacker"; reason = "Defending army destroyed"; break; }
            Side slain = null;
            foreach (var S in sides) if (S.general != null && slain == null && S.lossFrac > 0.35 && rng.Chance(0.006 + (S.lossFrac - 0.35) * 0.02)) slain = S;
            if (slain != null)
            {
                slain.generalSlain = true; slain.mor = 0;
                winner = slain == A ? "defender" : "attacker";
                reason = $"The {(slain == A ? "attacking" : "defending")} general fell; the army broke";
                break;
            }
            double thrA = COMBAT.fleeThreshold + M(A.mods, "fleeThreshold"), thrD = COMBAT.fleeThreshold + M(D.mods, "fleeThreshold") - (ctx.fort != null ? 15 : 0);
            bool fleeA = A.mor < thrA && rng.Chance((thrA - A.mor) * 0.06);
            bool fleeD = D.mor < thrD && rng.Chance((thrD - D.mor) * 0.06);
            if (fleeA && !fleeD) { winner = "defender"; reason = "Attackers broke and fled"; break; }
            if (fleeD && !fleeA) { winner = "attacker"; reason = "Defenders broke and fled"; break; }
            if (fleeA && fleeD) { winner = A.mor >= D.mor ? "attacker" : "defender"; reason = "Both sides wavered; the steadier held the field"; break; }
        }
        if (winner == null) { winner = "defender"; reason = "The attack stalled; the defenders held their ground"; }
        var survivors = sides.Select(S => { var u = new NumMap(); foreach (var zz in S.z.All) foreach (var kv in zz) if (kv.Key != "bodyguard") u[kv.Key] = Or(u[kv.Key], 0) + kv.Value; return u; }).ToArray();
        foreach (var S in sides) S.losses.Remove("bodyguard");
        int li = winner == "attacker" ? 1 : 0, wi = 1 - li;
        var W = sides[wi]; var L = sides[li];
        double winCav = 0; foreach (var kv in survivors[wi]) if (UNITS[kv.Key].cls == "cavalry") winCav += kv.Value;
        double pursuit = ctx.fort != null && li == 1 ? 0 : COMBAT.pursuit + Math.Min(0.15, winCav / Math.Max(1, unitCount(survivors[li])) * 0.1);
        foreach (var t in survivors[li].Keys()) { double k = Math.Floor(survivors[li][t] * pursuit); survivors[li][t] -= k; L.losses[t] = Or(L.losses[t], 0) + k; }
        double rec = M(W.mods, "recover");
        var recovered = new NumMap();
        if (rec > 0) foreach (var t in W.losses.Keys()) { double n = Math.Floor(W.losses[t] * Math.Min(0.6, rec)); if (n != 0) { survivors[wi][t] += n; W.losses[t] -= n; recovered[t] = n; } }
        return new BattleReport
        {
            winner = winner, reason = reason, rounds = rounds, log = log, terrain = ctx.terrain, assault = ctx.assault,
            fort = ctx.fort != null ? NumMap.Of(("level", ctx.fort.level), ("wallRatio", Round(wallRatio * 100) / 100)) : null,
            attacker = new SideReport { start = a.units, losses = A.losses, survivors = survivors[0], morale = Round(A.mor), strength = A.startStr },
            defender = new SideReport { start = d.units, losses = D.losses, survivors = survivors[1], morale = Round(D.mor), strength = D.startStr },
            recovered = recovered, generalSlain = A.generalSlain ? "attacker" : D.generalSlain ? "defender" : null,
        };
    }
}
