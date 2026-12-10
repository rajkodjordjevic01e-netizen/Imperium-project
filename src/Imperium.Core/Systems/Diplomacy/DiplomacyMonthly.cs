namespace Imperium.Sim;

/// <summary>diplomacy/monthly14.js: the monthly and yearly order of the 1.4 systems.</summary>
public static class DiplomacyMonthly
{
    public static void diplomacyMonthly(World state, Rng rng, bool yearly)
    { using var __prof = Imperium.Core.Prof.S("diplomacyMonthly");
        Standing.standingMonthly(state);
        Rivals.rivalsMonthly(state);
        Standing.gpSuspectMonthly(state);
        CasusBelli.claimsMonthly(state);
        Subjects.vassalsMonthly(state, rng);
        Subjects.federationsMonthly(state, rng);
        if (yearly || state.greatPowers == null) Standing.greatPowersYearly(state);
        GreatPowers.gpTributeMonthly(state);
        Networks.networksMonthly(state, rng);
        PrivateWars.privateWarsMonthly(state, rng);
    }
}
