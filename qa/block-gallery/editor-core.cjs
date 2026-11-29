// Reuse the existing actual-editor preservation scenarios against this fixture server.
const fs=require('node:fs'),Module=require('node:module');
process.env.QA_MATCH ||= 'opening|insert a block|empty state|formatting|3D media';
process.env.QA_OUTPUT ||= 'docs/qa/block-gallery-20261129/editor-core';
const source=fs.readFileSync(require.resolve('../journal-blocks-approved/check.cjs'),'utf8').replaceAll('http://127.0.0.1:18771','http://127.0.0.1:18787');
const suite=new Module(__filename,module);suite.paths=module.paths;suite._compile(source,__filename);
