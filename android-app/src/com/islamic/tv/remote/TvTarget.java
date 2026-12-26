package com.islamic.tv.remote;

/** Target choice only. A device ID never authorizes access to a TV or a credential. */
final class TvTarget {
    private TvTarget() {}

    // Runs after the storage guard, before Studio reads its per-origin fleet. Explicit
    // choices select this origin. A normal reopen keeps Studio's most recent room.
    static final String SELECT_ORIGIN = "<script>(function(){try{"
            + "var k='itv.fleet.v1',f=JSON.parse(localStorage.getItem(k));"
            + "if(!f||!Array.isArray(f.tvs))return;"
            + "var t=f.tvs.find(function(t){return t&&t.ip===location.hostname&&Number(t.port)===Number(location.port)});"
            + "f.activeId=t?t.id:null;localStorage.setItem(k,JSON.stringify(f));"
            + "}catch(e){}})()</script>";

    static boolean matches(String savedId, String actualId) {
        return savedId.isEmpty() || savedId.equalsIgnoreCase(actualId);
    }

    static boolean moved(String savedId, String actualId, boolean paired) {
        return paired && !savedId.isEmpty() && matches(savedId, actualId);
    }

    static boolean onlyChoice(String saved, int found, int reachable) {
        return saved.isEmpty() && found == 1 && reachable == 1;
    }
}
