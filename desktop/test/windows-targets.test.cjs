'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Arch}=require('builder-util');
require('app-builder-lib');
const {PlatformPackager}=require('app-builder-lib/out/platformPackager');
const {validateConfiguration}=require('app-builder-lib/out/util/config/config');
const {scripts}=require('../package.json');
const {version}=require('../../package.json');

function configure(job){
  const file=require.resolve('../builder.cjs');
  const saved=process.env.SHOUJO_WIN_JOB;
  if(job)process.env.SHOUJO_WIN_JOB=job;else delete process.env.SHOUJO_WIN_JOB;
  delete require.cache[file];
  try{return require(file);}
  finally{
    if(saved===undefined)delete process.env.SHOUJO_WIN_JOB;else process.env.SHOUJO_WIN_JOB=saved;
    delete require.cache[file];
  }
}

for(const job of [null,'build-X2Ni32']){
  test('the locked builder resolves one self-contained Windows target: '+(job??'development'),async()=>{
    const config=configure(job),stage=job?'.scratch/'+job+'/stage':'.stage';
    await validateConfiguration(config,{add(){}});
    assert.deepEqual(config.directories,{app:stage+'/app',output:job?'.scratch/'+job+'/candidate':'release'});
    assert.deepEqual(config.extraResources,(job?['TownLight.exe']:['game-assets','TownLight.exe']).map(to=>({from:stage+'/'+to,to})));
    if(job){
      assert.equal(typeof config.afterPack,'function');
      await assert.rejects(config.afterPack({appOutDir:'release/win-unpacked'}),/Unexpected Windows output/);
    }
    assert.deepEqual(config.win.target,[{target:'zip',arch:['x64']}]);
    assert.equal(config.win.icon,stage+'/icon.png');
    assert.ok(!config.nsis&&!config.portable);
    assert.equal(config.asar,true);
    for(const flag of ['runAsNode','enableNodeOptionsEnvironmentVariable','enableNodeCliInspectArguments','grantFileProtocolExtraPrivileges'])
      assert.equal(config.electronFuses[flag],false,flag);
    for(const flag of ['onlyLoadAppFromAsar','enableEmbeddedAsarIntegrityValidation'])
      assert.equal(config.electronFuses[flag],true,flag);
    const builder={config,platformSpecificBuildOptions:config.win,platform:{buildConfigurationKey:'win'},appInfo:{version}};
    for(const method of ['expandMacro','expandArtifactNamePattern','artifactPatternConfig','computeArtifactName'])
      builder[method]=PlatformPackager.prototype[method];
    const name=builder.expandArtifactNamePattern(config.zip,'zip',Arch.x64,'unused',false);
    assert.equal(name,'Shoujo-Unpacked-'+version+'-x64.zip');
  });
}
test('the package command cannot select an arbitrary job directory or publish artifacts',()=>{
  assert.deepEqual(scripts['package:win'].split(/\s+/),['node','package-win.mjs','--win','zip','--x64','--publish','never']);
  for(const job of ['../build-abcdef','stage-abcdef','build-abcdef/next','build-not-six'])assert.throws(()=>configure(job),/Invalid Windows job/);
});
