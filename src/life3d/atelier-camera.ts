import type {Anchor} from "./catalog.ts";

// Only replace the life lens. Actor positions, pathing and inspection closeups
// continue to use the shipped anchor coordinates and hand tracking.
type Composition=Pick<Anchor,"camera"|"target"|"fov">;
const lenses:Record<string,Composition>={
  "room/desk":{camera:[-2.258,1.106,-.42],target:[-1.639,1.038,-1.728],fov:43},
  "room/window":{camera:[.131,1.396,-.342],target:[-.601,1.289,-2.608],fov:36},
  "room/kitchen":{camera:[1.067,1.372,-.672],target:[1.926,1.08,.651],fov:45},
  "commerce/default":{camera:[34.871,1.169,.686],target:[32.201,1.296,-3.371],fov:34},
  "classroom/desk":{camera:[-1.058,1.169,-1.707],target:[-2.329,1.036,-3.107],fov:33},
  "library/desk":{camera:[-2.599,1.146,-2.951],target:[-.873,1.029,-4.307],fov:31},
  "rooftop/bench":{camera:[-1.032,.976,-1.165],target:[-1.586,.884,-4.327],fov:34},
  "school/default":{camera:[-4.919,1.186,112.372],target:[-1.767,1.189,108.856],fov:32}
};
export function compose(place:string,id:string,anchor:Anchor):Anchor{
  const lens=lenses[place+"/"+id];
  return lens?{...anchor,...lens}:anchor;
}
