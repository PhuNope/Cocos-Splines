'use strict';
// Local archive only. Never creates Git tags or GitHub Releases.
// Explicit npm package invocation is required; CI uses package-preview instead.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {stageDistribution,auditPackage}=require('./distribution-layout.cjs');
const root=path.resolve(__dirname,'..');
const version=require(path.join(root,'package.json')).version;
const out=path.join(root,'..','cocos-splines-'+version+'.zip');
const staged=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-splines-local-package-'));
try{
    const target=path.join(staged,'cocos-splines');
    stageDistribution(root,target);
    const audit=auditPackage(target,{installExamples:true});
    console.log('LOCAL DISTRIBUTION AUDIT: '+JSON.stringify(audit));
    if(process.argv.includes('--dry-run')){
        console.log('DRY RUN: no ZIP, tag or release created.');
    }else{
        const archive=path.join(staged,'distribution.zip');
        // Same root layout as preview: package.json directly after one unzip.
        cp.execFileSync('zip',['-q','-r',archive,'.'],{cwd:target});
        cp.execFileSync('unzip',['-t',archive],{stdio:'pipe'});
        fs.copyFileSync(archive,out);
        console.log('Local ZIP (not published): '+out+' ('+fs.statSync(out).size+' bytes)');
    }
}finally{fs.rmSync(staged,{recursive:true,force:true});}
