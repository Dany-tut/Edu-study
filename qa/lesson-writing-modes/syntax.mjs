import fs from 'node:fs'
import {transformSync} from 'esbuild'
for(const p of ['src/pages/teacher/TeacherCourseEditorPage.tsx','src/components/teacher/konspektRich/KonspektRichEditor.tsx','src/components/teacher/konspektRich/KonspektOutline.tsx','src/components/teacher/konspektRich/konspektStructure.ts']) {transformSync(fs.readFileSync(p,'utf8'),{loader:p.endsWith('.tsx')?'tsx':'ts'});console.log('PASS syntax',p)}
