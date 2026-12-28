"use strict";
const assert=require("node:assert/strict");
const {stat}=require("node:fs/promises");
const {getCurrentFuseWire,FuseV1Options}=require("@electron/fuses");
const {FuseState}=require("@electron/fuses/dist/constants");
const {electronFuses}=require("../builder.cjs");

// The build configuration cannot certify itself. Require the same independent
// minimum policy both there and on the Windows executable extracted from ZIP.
const policy={
  RunAsNode:false,EnableNodeOptionsEnvironmentVariable:false,EnableNodeCliInspectArguments:false,
  GrantFileProtocolExtraPrivileges:false,OnlyLoadAppFromAsar:true,EnableEmbeddedAsarIntegrityValidation:true
};
async function verify(exe){
  assert.ok(exe&&/\.exe$/i.test(exe)&&(await stat(exe)).isFile(),"Pass the extracted Windows executable");
  const wire=await getCurrentFuseWire(exe);
  for(const [name,expected] of Object.entries(policy)){
    const key=name[0].toLowerCase()+name.slice(1);
    assert.equal(electronFuses[key],expected,"Builder "+name);
    const index=FuseV1Options[name];
    assert.ok(Number.isInteger(index),"Unknown Windows fuse "+name);
    assert.equal(wire[index],expected?FuseState.ENABLE:FuseState.DISABLE,"Executable "+name);
  }
  console.log("Verified Windows executable fuses: "+Object.keys(policy).join(", "));
}
verify(process.argv[2]).catch(error=>{console.error(error);process.exitCode=1;});
