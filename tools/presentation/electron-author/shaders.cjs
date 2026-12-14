'use strict';
// Trusted literals compiled into app.asar. No model path or author input can select shader or program text.
const shaderPaths=new Set([
  'fragshadersrccolorblend.frag','fragshadersrcmaskpremultipliedalpha.frag','fragshadersrcpremultipliedalphablend.frag',
  'fragshadersrccopy.frag','vertshadersrccopy.vert','fragshadersrcpremultipliedalpha.frag','vertshadersrcmasked.vert',
  'fragshadersrcalphablend.frag','vertshadersrcblend.vert','fragshadersrcsetupmask.frag','vertshadersrcsetupmask.vert',
  'vertshadersrc.vert','fragshadersrcmaskinvertedpremultipliedalpha.frag'
]);
const prefix='g1-cubism-local/shaders/';
const shaderName=key=>typeof key==='string'&&key.startsWith(prefix)&&shaderPaths.has(key.slice(prefix.length))?key.slice(prefix.length):null;
module.exports={shaderName,shaderPaths};
