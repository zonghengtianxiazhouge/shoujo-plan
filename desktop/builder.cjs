// Invoked from desktop/ with app files in an ASAR, separately-addressable immutable game content outside it.
const {devDependencies}=require("./package.json");
module.exports={appId:"org.shoujoplan.desktop",productName:"少女计划",electronVersion:devDependencies.electron,
  directories:{app:".stage/app",output:"release"},asar:true,npmRebuild:false,
  files:["**/*"],extraResources:[{from:".stage/game-assets",to:"game-assets"}],
  compression:"normal",forceCodeSigning:false,electronFuses:{runAsNode:false},
  // The zip target archives the complete win-unpacked app, not another NSIS program.
  win:{target:[{target:"zip",arch:["x64"]},{target:"portable",arch:["x64"]},{target:"nsis",arch:["x64"]}],
    artifactName:"Shoujo-Unpacked-${version}-${arch}.${ext}",icon:".stage/icon.png",signExecutable:false},
  nsis:{oneClick:false,perMachine:false,allowElevation:false,allowToChangeInstallationDirectory:true,deleteAppDataOnUninstall:false,
    artifactName:"Shoujo-Setup-${version}-${arch}.${ext}"},
  // In locked builder 26.18.0, true omits UNPACK_DIR_NAME to use per-launch $PLUGINSDIR.
  // false (despite the upstream option description) emits a generated per-build TEMP suffix.
  portable:{artifactName:"Shoujo-Portable-${version}-${arch}.${ext}",unpackDirName:true},
  linux:{target:"dir",executableName:"shoujo-plan",icon:".stage/icon.png",category:"Game"}};
