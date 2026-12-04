'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {Arch}=require('builder-util');
// Load the builder public entry first to initialize its platform classes.
require('app-builder-lib');
const {PlatformPackager}=require('app-builder-lib/out/platformPackager');
const {NsisTarget}=require('app-builder-lib/out/targets/nsis/NsisTarget');
const {validateConfiguration}=require('app-builder-lib/out/util/config/config');
const config=require('../builder.cjs');
const pkg=require('../package.json');
const app=require('../../package.json');

test('Windows one-step packaging includes the x64 folder ZIP and both existing EXEs',()=>{
  assert.deepEqual(config.win.target.map(t=>[t.target,t.arch]).sort(),[
    ['nsis',['x64']],['portable',['x64']],['zip',['x64']]
  ]);
  assert.match(pkg.scripts['package:win'],/\s--win nsis portable zip --x64 --publish never$/);
  assert.equal(config.nsis.perMachine,false);
  assert.equal(config.nsis.deleteAppDataOnUninstall,false);
  assert.deepEqual(config.extraResources,[{from:'.stage/game-assets',to:'game-assets'}]);
  assert.equal(config.asar,true);
  assert.deepEqual(config.electronFuses,{runAsNode:false});
});

test('locked electron-builder keeps the installer/portable names separate from the folder ZIP',()=>{
  // Exercise the same macro/option precedence called by NsisTarget and ArchiveTarget,
  // without downloading Electron or rebuilding a full package in the unit suite.
  const packager={config,platformSpecificBuildOptions:config.win,
    platform:{buildConfigurationKey:'win'},appInfo:{version:app.version}};
  for(const name of ['expandArtifactNamePattern','artifactPatternConfig','computeArtifactName','expandMacro']) {
    packager[name]=PlatformPackager.prototype[name];
  }
  const names=[
    packager.expandArtifactNamePattern(config.nsis,'exe',Arch.x64,'unused',false),
    packager.expandArtifactNamePattern(config.portable,'exe',Arch.x64,'unused',false),
    packager.expandArtifactNamePattern(config.zip,'zip',Arch.x64,'unused',false),
  ];
  assert.deepEqual(names,[
    'Shoujo-Setup-'+app.version+'-x64.exe',
    'Shoujo-Portable-'+app.version+'-x64.exe',
    'Shoujo-Unpacked-'+app.version+'-x64.zip',
  ]);
});

test('locked NSIS builder actually omits the shared-directory macro for the portable EXE',async()=>{
  await validateConfiguration(config,{add(){}});
  async function portableDefines(portable){
    let captured;
    const packager={config:{...config,portable},platformSpecificBuildOptions:config.win,projectDir:'fixture',
      info:{metadata:{},buildResourcesDir:'fixture',async emitArtifactBuildStarted(){}},
      appInfo:{id:config.appId,name:app.name,sanitizedName:app.name,productName:config.productName,productFilename:config.productName,
        version:app.version,buildVersion:app.version,copyright:'Fixture',description:'Fixture',getVersionInWeirdWindowsForm:()=>app.version+'.0'},
      expandArtifactNamePattern:()=> 'fixture.exe',getIconPath:async()=>null,compression:config.compression,
      // Builder calls this after computing real NSIS macros and before invoking makensis.
      packagerOptions:{effectiveOptionComputed:async ([defines])=>{captured=defines;return true;}}};
    const helper={refCount:0,async packArch(){
      return {fileInfo:{path:'fixture.7z',sha512:Buffer.alloc(64).toString('base64')},unpackedSize:1,storedMemberFiles:[]};
    }};
    const target=new NsisTarget(packager,'fixture','portable',helper);
    await target.buildInstaller(new Map([[Arch.x64,'fixture']]));
    assert.ok(captured);
    return captured;
  }
  assert.equal(Object.hasOwn(await portableDefines(config.portable),'UNPACK_DIR_NAME'),false);
  // The pinned implementation differs from its option documentation. Exercise
  // the old behavior so this test fails if the condition changes across upgrades.
  assert.equal(typeof (await portableDefines({...config.portable,unpackDirName:false})).UNPACK_DIR_NAME,'string');
});
