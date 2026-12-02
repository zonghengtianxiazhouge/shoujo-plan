import debugTemplate from "./index.html";

// Explicit lab URLs keep their own DOM, cache keys and original file:// entry point.
// A player opening the default route never mounts a debug panel or starts a second world.
if (["p1","p2","p3","p4","mio"].includes(new URLSearchParams(location.search).get("mode") ?? "")) {
  const lab=new DOMParser().parseFromString(debugTemplate,"text/html");
  document.title=lab.title;
  document.getElementById("player-style")!.replaceWith(lab.querySelector("style")!);
  lab.body.querySelector("script")!.remove();
  document.body.replaceChildren(...Array.from(lab.body.childNodes));
  void import("./browser.ts");
} else {
  void import("../player/browser.ts");
}
