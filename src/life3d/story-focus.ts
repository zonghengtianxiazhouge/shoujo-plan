/** Presentation-only message; no model request, character command, save or clock. */
export const SCENE_STORY_FOCUS="shoujo-scene-story-focus";
export function setSceneStoryFocus(container:ParentNode,active:boolean):void {
  const scene=container instanceof Element && container.id==="life-scene"?container:container.querySelector("#life-scene");
  scene?.dispatchEvent(new CustomEvent(SCENE_STORY_FOCUS,{detail:active}));
}
