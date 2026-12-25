// Physical files, shared across e.g. school/field and street/residential/commerce.
// Source-only workshop viewer and cleanup of retired preview builds.
export const artFiles=new Map(["room","street","classroom","library","canteen","field","rooftop"]
  .map(id=>["places/"+id+".glb","places/"+id+"-art.glb"] as const));
