import { contentAsset } from "../adapters/game-assets.ts";

// Desktop loads these from its existing game-content manifest. The single
// file Web player packs the same non-executable assets for offline reading.
export const albumMedia={
  classroom:contentAsset("backgrounds","late-classroom.png"),
  pair:contentAsset("portraits","mio-rina-after-school.png"),
  pause:contentAsset("cg","mio-pauses.png"),
  relief:contentAsset("cg","mio-relieved.png"),
  shop:contentAsset("backgrounds","evening-bookstore.png"),
  variants:contentAsset("portraits","mio-bookshop-variants.png"),
  mystery:contentAsset("cg","mio-mystery.png"),
  classroomClue:contentAsset("cg","mio-reading-clue.png"),
  retake:contentAsset("cg","mio-covers-solution.png"),
  lunch:contentAsset("cg","across-from-chinatsu.png"),
  library:contentAsset("cg","pages-with-shiori.png"),
  checkout:contentAsset("cg","mio-second-slip.png"),
  conversation:contentAsset("portraits","mio-conversation.png"),
};
