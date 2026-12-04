// Invoked from desktop/ with app files in an ASAR, separately-addressable immutable game content outside it.
const {devDependencies}=require("./package.json");
module.exports={appId:"org.shoujoplan.desktop",productName:"少女计划",electronVersion:devDependencies.electron,
  directories:{app:".stage/app",output:"release"},asar:true,npmRebuild:false,
  files:["**/*"],extraResources:[{from:".stage/game-assets",to:"game-assets"}],
  compression:"normal",forceCodeSigning:false,
  win:{target:[{target:"portable",arch:["x64"]},{target:"nsis",arch:["x64"]}],icon:".stage/icon.png",signExecutable:false},
  nsis:{oneClick:false,perMachine:false,allowElevation:false,allowToChangeInstallationDirectory:true,deleteAppDataOnUninstall:false,
    artifactName:"Shoujo-Setup-${version}-${arch}.${ext}"},
  portable:{artifactName:"Shoujo-Portable-${version}-${arch}.${ext}"},
  linux:{target:"dir",executableName:"shoujo-plan",icon:".stage/icon.png",category:"Game"}};
