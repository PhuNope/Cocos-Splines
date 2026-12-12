'use strict';
// Shared distribution contract for preview and explicitly requested local ZIPs.
// No publishing, tagging or native Creator invocation.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const ENTRIES=Object.freeze(['package.json','README.md','README_VI.md','CHANGELOG.md','LICENSE','assets','dist','docs','examples']);
function safePath(root,relative){
    assert(typeof relative==='string'&&relative.length>0&&!path.isAbsolute(relative)&&!relative.includes('\\'),'Invalid package path: '+relative);
    const abs=path.resolve(root,relative);
    assert(abs.startsWith(path.resolve(root)+path.sep),'Package path escapes root: '+relative);
    return abs;
}
function regular(root,relative){
    const abs=safePath(root,relative);
    assert(fs.lstatSync(abs).isFile(),'Missing regular package file: '+relative);
    return abs;
}
function walk(base,visit){
    for(const item of fs.readdirSync(base,{withFileTypes:true})){
        const file=path.join(base,item.name);
        assert(!item.isSymbolicLink(),'Package symlink: '+file);
        if(item.isDirectory())walk(file,visit);
        else{
            assert(item.isFile(),'Unsupported package entry: '+file);
            assert(!/\.(zip|7z|rar|tar|tgz|gz)$/i.test(item.name),'Nested archive: '+file);
            visit(file);
        }
    }
}
/** Does not load the Editor extension or execute its scene methods. */
function auditPackage(root,{installExamples=false,preview=false}={}){
    root=path.resolve(root);
    let files=0;
    const expected=new Set([...ENTRIES,...(preview?['PREVIEW_BUILD.txt']:[])]);
    for(const item of fs.readdirSync(root))assert(expected.has(item),'Unexpected package root entry: '+item);
    for(const item of expected)assert(fs.existsSync(safePath(root,item)),'Missing package root entry: '+item);
    walk(root,()=>files++);
    const pkg=JSON.parse(fs.readFileSync(regular(root,'package.json'),'utf8'));
    assert.equal(pkg.name,'cocos-splines');
    regular(root,pkg.main);regular(root,pkg.contributions.scene.script);
    assert(fs.statSync(safePath(root,pkg.contributions['asset-db'].mount.path)).isDirectory(),'Missing asset-db mount');
    const inspectors=Object.values(pkg.contributions.inspector.section.node);
    for(const relative of inspectors)regular(root,relative);
    for(const menu of pkg.contributions.menu)assert(pkg.contributions.messages[menu.message]?.methods?.length,'Unresolved menu message: '+menu.message);
    const uuids=new Set();let scripts=0;
    walk(path.join(root,'assets'),file=>{
        if(!file.endsWith('.ts'))return;
        const meta=JSON.parse(fs.readFileSync(regular(root,path.relative(root,file)+'.meta'),'utf8'));
        assert.equal(meta.importer,'typescript');
        assert.match(meta.uuid,/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,'Invalid script UUID: '+file);
        const uuid=meta.uuid.toLowerCase();assert(!uuids.has(uuid),'Duplicate script UUID: '+file);
        uuids.add(uuid);scripts++;
    });
    // Installer is intentionally a dependency-free Node module, not the Editor entry.
    const installer=require(regular(root,'dist/SplineExampleInstaller.js'));
    const examples=installer.EXAMPLE_FILES;
    assert(Array.isArray(examples)&&examples.length>0,'Empty example catalog');
    const destinations=new Set();
    for(const [destination,source] of examples){
        assert(!destinations.has(destination),'Duplicate example target: '+destination);
        destinations.add(destination);safePath(root,destination);
        regular(root,source);
    }
    for(const file of ['docs/native-qa/compare-route-traces.cjs','dist/SplineRouteTraceComparison.js','docs/native-qa/view-route-trace.cjs','docs/native-qa/analyze-route-trace.cjs','dist/SplineRouteTraceViewer.js','dist/SplineRouteTraceAnalysis.js','dist/SplineRouteTelemetry.js','dist/SplineLengthDiagnostics.js','docs/native-qa/compare-native-profiles.cjs','docs/native-qa/review-native-performance.cjs','docs/native-qa/review-native-geometry.cjs','docs/native-qa/geometry-review-template.json','docs/native-qa/performance-review-template.json','docs/native-qa/compare-lod-health.cjs','docs/native-qa/lod-qa-acceptance.cjs','docs/native-qa/review-native-roll.cjs','docs/native-qa/validate-lod-camera-probe.cjs','docs/native-qa/compare-lod-textures.cjs','docs/native-qa/compare-lod-serialization.cjs','docs/native-qa/validate-lod-serialization-sequence.cjs','docs/native-qa/validate-lod-creation-lifecycle.cjs','docs/native-qa/lod-qa-cases.json','dist/SplineLodHealthReport.js','docs/native-qa/comparison-template.json','docs/native-qa/README.md','docs/native-qa/population-qa-acceptance.cjs','docs/native-qa/placement-snapshot-diff.cjs','docs/native-qa/compare-population-profiles.cjs','docs/native-qa/review-native-population.cjs','docs/native-qa/review-native-train.cjs','docs/native-qa/gate-native-train.cjs','docs/native-qa/review-native-train-acceptance.cjs','docs/native-qa/TRAIN_ACCEPTANCE.md','docs/native-qa/TRAIN_PERFORMANCE.md','docs/native-qa/gate-native-population.cjs','docs/native-qa/review-population-acceptance.cjs','docs/native-qa/POPULATION_ACCEPTANCE.md','docs/native-qa/POPULATION_PERFORMANCE.md','docs/native-qa/POPULATION_QA_REVIEW.md',
        'examples/installable/Performance/NativePopulationProbe.ts','examples/installable/Performance/NativePopulationProbeMath.ts','examples/installable/Performance/PopulationBenchmarkEmpty.prefab','examples/installable/Performance/PopulationBenchmarkSetup.md','examples/installable/Performance/NativeProfilingSetup.ts','examples/installable/Performance/NATIVE_QA.md'])regular(root,file);
    if(installExamples){
        const project=fs.mkdtempSync(path.join(os.tmpdir(),'splines-package-audit-'));
        try{
            fs.mkdirSync(path.join(project,'assets'));
            const options={projectPath:project,extensionRoot:root};
            const first=installer.installSplineExamples(options);
            assert.equal(first.installed,examples.length);
            for(const [destination,source] of examples){
                const target=regular(first.folder,destination);
                assert(fs.readFileSync(target).equals(fs.readFileSync(regular(root,source))),'Installed example differs: '+destination);
                assert(!fs.existsSync(target+'.meta'),'Installer copied extension metadata: '+destination);
            }
            const second=installer.installSplineExamples(options);
            assert.equal(second.installed,0);assert.equal(second.updated,0);assert.equal(second.skipped,examples.length);
        }finally{fs.rmSync(project,{recursive:true,force:true});}
    }
    return {files,scripts,inspectors:inspectors.length,examples:examples.length,exampleInstallTested:installExamples,
        nativeAcceptance:'NOT_CERTIFIED'};
}
function stageDistribution(source,target){
    assert(!fs.existsSync(target),'Stage must not already exist: '+target);
    fs.mkdirSync(target,{recursive:true});
    for(const item of ENTRIES)fs.cpSync(safePath(source,item),safePath(target,item),{recursive:true});
    return auditPackage(target);
}
module.exports={ENTRIES,auditPackage,stageDistribution};
