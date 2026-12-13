import { contentAsset } from "../adapters/game-assets.ts";

// Desktop loads these from its existing game-content manifest. The single
// file Web player packs the same non-executable assets for offline reading.
export const albumMedia={
  classroom:contentAsset("backgrounds","late-classroom.png"),
  pair:contentAsset("portraits","mio-rina-after-school.png"),
  pause:contentAsset("cg","mio-pauses.png"),
  relief:contentAsset("cg","mio-relieved.png"),
};
