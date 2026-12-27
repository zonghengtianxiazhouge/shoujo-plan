'use strict';
const {getCurrentFuseWire,FuseV1Options}=require('@electron/fuses');
const {FuseState}=require('@electron/fuses/dist/constants');
const {electronFuses}=require('../builder.cjs');

// Read the shipped executable, not the installed development Electron binary.
getCurrentFuseWire(process.argv[2]).then(wire=>{
  for(const [option,enabled] of Object.entries(electronFuses)){
    const key=option[0].toUpperCase()+option.slice(1);
    if(wire[FuseV1Options[key]]!==(enabled?FuseState.ENABLE:FuseState.DISABLE))
      throw Error('Unexpected Windows ZIP fuse: '+key);
  }
  console.log('Extracted Windows ZIP fuses verified');
});
