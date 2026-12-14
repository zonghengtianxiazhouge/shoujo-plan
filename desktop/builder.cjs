// Invoked from desktop/ with app files in an ASAR, separately-addressable immutable game content outside it.
const fs=require('node:fs'),path=require('node:path');
const author=fs.existsSync(path.join(__dirname,'.stage/app/g1-author/package.json'));
const {devDependencies}=require("./package.json");
module.exports={appId:"org.shoujoplan.desktop",productName:"少女计划",electronVersion:devDependencies.electron,
  directories:{app:".stage/app",output:"release"},asar:true,npmRebuild:false,
  files:["**/*"],extraResources:[{from:".stage/game-assets",to:"game-assets"},...(author?[{from:".stage/g1-author-assets",to:"g1-author-assets"}]:[])],
  compression:"normal",forceCodeSigning:false,electronFuses:{runAsNode:false},
  // The zip target archives the complete win-unpacked app, not another NSIS program.
  win:{target:[{target:"zip",arch:["x64"]}],
    ...(author?{extraFiles:[{from:"g1-story-play.cmd",to:"独立剧情试玩.cmd"},{from:"g1-author-launch.cmd",to:"演出作者验镜.cmd"}]}:{}),
    artifactName:(author?"Shoujo-Author-PRIVATE-":"Shoujo-Unpacked-")+"${version}-${arch}.${ext}",icon:".stage/icon.png",signExecutable:false},
  linux:{target:"dir",executableName:"shoujo-plan",icon:".stage/icon.png",category:"Game"}};
