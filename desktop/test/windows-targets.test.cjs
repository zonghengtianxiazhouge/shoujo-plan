'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {Arch}=require('builder-util');
// Load the builder public entry first to initialize its platform classes.
require('app-builder-lib');
const {PlatformPackager}=require('app-builder-lib/out/platformPackager');
const {validateConfiguration}=require('app-builder-lib/out/util/config/config');
const config=require('../builder.cjs');
const pkg=require('../package.json');
const app=require('../../package.json');

test('Windows packaging ships only the x64 folder ZIP',()=>{
  assert.deepEqual(config.win.target,[{target:'zip',arch:['x64']}]);
  assert.match(pkg.scripts['package:win'],/\s--win zip --x64 --publish never$/);
  assert.equal(config.nsis,undefined);
  assert.equal(config.portable,undefined);
  assert.deepEqual(config.extraResources,[
    {from:'.stage/game-assets',to:'game-assets'},
    {from:'.stage/TownLight.exe',to:'TownLight.exe'},
  ]);
  assert.equal(config.asar,true);
  assert.deepEqual(config.electronFuses,{runAsNode:false,enableNodeOptionsEnvironmentVariable:false,
    enableNodeCliInspectArguments:false,grantFileProtocolExtraPrivileges:false,
    onlyLoadAppFromAsar:true,enableEmbeddedAsarIntegrityValidation:true});
});

test('locked builder validates the ZIP-only configuration and public filename',async()=>{
  await validateConfiguration(config,{add(){}});
  const packager={config,platformSpecificBuildOptions:config.win,
    platform:{buildConfigurationKey:'win'},appInfo:{version:app.version}};
  for(const name of ['expandArtifactNamePattern','artifactPatternConfig','computeArtifactName','expandMacro']) {
    packager[name]=PlatformPackager.prototype[name];
  }
  assert.equal(packager.expandArtifactNamePattern(config.zip,'zip',Arch.x64,'unused',false),
    'Shoujo-Unpacked-'+app.version+'-x64.zip');
});
