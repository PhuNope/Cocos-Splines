'use strict';
/**
 * Stages a TEST-ONLY, directly installable Cocos Creator extension directory.
 * GitHub Actions upload-artifact creates the ONE downloadable ZIP.
 * DO NOT generate a ZIP here: uploading it would wrap ZIP inside another ZIP.
 * No Git tags, releases, asset publishing or native Editor interactions.
 */
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const pkg=require(path.join(root,'package.json'));
const rawSha=process.env.BUILD_SHA||process.env.GITHUB_SHA||'';
const sha=/^[0-9a-f]{7,40}$/i.test(rawSha)?rawSha.toLowerCase():'local';
const outputDir=path.join(root,'builds');
const extension=path.join(outputDir,'cocos-splines');
const {stageDistribution,auditPackage}=require('./distribution-layout.cjs');
fs.mkdirSync(outputDir,{recursive:true});
// Always start clean: stale files cannot leak into the installable extension.
fs.rmSync(extension,{recursive:true,force:true});
stageDistribution(root,extension);
fs.writeFileSync(path.join(extension,'PREVIEW_BUILD.txt'),[
    'Cocos Splines V2 — TEST BUILD ONLY',
    'Branch: v2',
    'Commit: '+sha,
    'Extension package version: '+pkg.version,
    'Cocos-Gizmos v3.0.3+ or matching development build is required.',
    'Download is one GitHub Actions ZIP. No ZIP is nested inside this package.',
    'Extract the downloaded ZIP directly into <project>/extensions/cocos-splines/.',
    'No tag or release has been created.',
    'Native Cocos Creator Editor acceptance is not yet certified.',
    '',
].join('\n'));
const audit=auditPackage(extension,{preview:true,installExamples:true});
console.log('PREVIEW DISTRIBUTION AUDIT: '+JSON.stringify(audit));
console.log('V2 SINGLE-LAYER PREVIEW: '+extension);
console.log('GitHub Actions uploads this directory as ONE ZIP; it contains no ZIP.');
