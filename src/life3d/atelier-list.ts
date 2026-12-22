// Physical files, shared across e.g. school/field and street/residential/commerce.
// The renderer, desktop allow-list and offline packer consume this same set.
export const artFiles=new Map(["room","street","classroom","library","canteen","field","rooftop"]
  .map(id=>["places/"+id+".glb","places/"+id+"-art.glb"] as const));
