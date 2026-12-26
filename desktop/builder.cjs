// Invoked from desktop/ with app files in an ASAR, separately-addressable immutable game content outside it.
const {devDependencies}=require("./package.json");
module.exports={appId:"org.shoujoplan.desktop",productName:"少女计划",electronVersion:devDependencies.electron,
  directories:{app:".stage/app",output:"release"},asar:true,npmRebuild:false,
  files:["**/*"],extraResources:[{from:".stage/game-assets",to:"game-assets"},{from:".stage/TownLight.exe",to:"TownLight.exe"}],
  compression:"normal",forceCodeSigning:false,electronFuses:{runAsNode:false},
  // The zip target archives the complete win-unpacked app, not another NSIS program.
  win:{target:[{target:"zip",arch:["x64"]}],
    artifactName:"Shoujo-Unpacked-${version}-${arch}.${ext}",icon:".stage/icon.png",signExecutable:false},
  linux:{target:"dir",executableName:"shoujo-plan",icon:".stage/icon.png",category:"Game"}};
