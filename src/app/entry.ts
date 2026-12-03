// Old lab bookmarks resolve to the separately distributed debug build.
const requested = new URLSearchParams(location.search).get("mode");
if (requested && ["p1","p2","p3","p4","mio"].includes(requested)) {
  location.replace(new URL("debug/index.html" + location.search,location.href).href);
} else {
  void import("../player/browser.ts").then(({startPlayer}) => startPlayer());
}
